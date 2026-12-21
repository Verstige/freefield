'use client';

import type {
  AnimeStyle,
  Artifact,
  CharacterProfile,
  CharacterView,
  CinemaProject,
  CredentialRecord,
  FreeFieldError,
  GenerationRequestInput,
  GenerationStats,
  Job,
  ModelDescriptor,
  ProviderDescriptor,
} from '@freefield/core';

import type { CharacterInput, ProjectInput } from '@freefield/core';

export interface Recovery {
  readonly remediation: string;
  readonly retry: 'idempotent' | 'changed_request' | 'none';
}

/** The error shape every route returns when a domain failure reaches the wire. */
export interface ApiFailure {
  readonly code: FreeFieldError['code'];
  readonly message: string;
  readonly recovery: Recovery;
  readonly provider?: string;
  readonly field?: string;
  readonly keyUrl?: string;
  readonly model?: string;
  readonly capability?: string;
  readonly alternatives?: readonly string[];
  readonly artifactId?: string;
  readonly jobId?: string;
  readonly limit?: string;
  readonly observed?: number;
  readonly ceiling?: number;
  readonly status?: number;
  readonly providerMessage?: string;
  readonly retryAfterSeconds?: number;
  readonly elapsedMs?: number;
}

export class ApiError extends Error {
  readonly code: FreeFieldError['code'];
  readonly recovery: Recovery;
  readonly status: number;

  constructor(status: number, failure: ApiFailure) {
    super(failure.message);
    this.name = 'ApiError';
    this.code = failure.code;
    this.recovery = failure.recovery;
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    let failure: ApiFailure | undefined;
    try {
      const body = (await response.json()) as { error?: ApiFailure };
      failure = body.error;
    } catch {
      failure = undefined;
    }
    throw new ApiError(
      response.status,
      failure ?? {
        code: 'internal',
        message: `The request failed with status ${response.status}.`,
        recovery: {
          remediation: 'Check the studio server log for the failure, then try the request again.',
          retry: 'none',
        },
      },
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export interface ModelsPayload {
  readonly providers: readonly ProviderDescriptor[];
  readonly models: readonly ModelDescriptor[];
  readonly credentials: readonly CredentialRecord[];
}

export interface UploadedFile {
  readonly id: string;
  readonly path: string;
  readonly name: string;
  readonly mimeType: string;
  readonly bytes: number;
}

export const api = {
  listModels: (): Promise<ModelsPayload> => request('/api/models'),

  getModel: (id: string): Promise<{ model: ModelDescriptor }> =>
    request(`/api/models/${encodeURIComponent(id)}`),

  listCredentials: (): Promise<{ credentials: readonly CredentialRecord[] }> =>
    request('/api/credentials'),

  setCredential: (provider: string, secret: string): Promise<{ credential: CredentialRecord }> =>
    request('/api/credentials', {
      method: 'POST',
      body: JSON.stringify({ provider, secret }),
    }),

  removeCredential: (provider: string): Promise<{ removed: boolean }> =>
    request(`/api/credentials/${encodeURIComponent(provider)}`, { method: 'DELETE' }),

  validateCredential: (provider: string): Promise<{ credential: CredentialRecord }> =>
    request(`/api/credentials/${encodeURIComponent(provider)}/validate`, { method: 'POST' }),

  listJobs: (): Promise<{ jobs: readonly Job[] }> => request('/api/jobs'),

  createJob: (input: GenerationRequestInput): Promise<{ job: Job }> =>
    request('/api/jobs', { method: 'POST', body: JSON.stringify(input) }),

  getJob: (id: string): Promise<{ job: Job }> => request(`/api/jobs/${encodeURIComponent(id)}`),

  cancelJob: (id: string): Promise<{ job: Job }> =>
    request(`/api/jobs/${encodeURIComponent(id)}/cancel`, { method: 'POST' }),

  listArtifacts: (): Promise<{ artifacts: readonly Artifact[] }> => request('/api/artifacts'),

  listCharacters: (): Promise<{ characters: readonly CharacterProfile[] }> =>
    request('/api/characters'),

  createCharacter: (input: CharacterInput): Promise<{ character: CharacterProfile }> =>
    request('/api/characters', { method: 'POST', body: JSON.stringify(input) }),

  getCharacter: (id: string): Promise<{ character: CharacterProfile }> =>
    request(`/api/characters/${encodeURIComponent(id)}`),

  buildCharacterSheet: (
    id: string,
    styleId: string,
  ): Promise<{ character: CharacterProfile; views: readonly CharacterView[] }> =>
    request(`/api/characters/${encodeURIComponent(id)}/sheet`, {
      method: 'POST',
      body: JSON.stringify({ styleId }),
    }),

  listProjects: (): Promise<{ projects: readonly CinemaProject[] }> => request('/api/projects'),

  createProject: (input: ProjectInput): Promise<{ project: CinemaProject }> =>
    request('/api/projects', { method: 'POST', body: JSON.stringify(input) }),

  getProject: (id: string): Promise<{ project: CinemaProject }> =>
    request(`/api/projects/${encodeURIComponent(id)}`),

  renderProject: (id: string): Promise<{ project: CinemaProject }> =>
    request(`/api/projects/${encodeURIComponent(id)}/render`, { method: 'POST' }),

  assembleProject: (id: string): Promise<{ artifact: Artifact }> =>
    request(`/api/projects/${encodeURIComponent(id)}/assemble`, { method: 'POST' }),

  listStyles: (): Promise<{ styles: readonly AnimeStyle[] }> => request('/api/styles'),

  stats: (): Promise<GenerationStats> => request('/api/stats'),

  uploadReference: async (file: File): Promise<UploadedFile> => {
    const body = new FormData();
    body.append('file', file);
    const response = await request<{ upload: UploadedFile }>('/api/uploads', {
      method: 'POST',
      body,
    });
    return response.upload;
  },
};

export function artifactFileUrl(artifactId: string): string {
  return `/api/artifacts/${encodeURIComponent(artifactId)}/file`;
}
