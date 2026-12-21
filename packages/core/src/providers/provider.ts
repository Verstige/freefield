import type {
  ArtifactKind,
  FreeFieldError,
  GenerationRequest,
  JobState,
  ModelDescriptor,
  ProviderDescriptor,
  ReferenceRole,
  Result,
} from '../domain/index.js';

export interface ProviderArtifact {
  readonly kind: ArtifactKind;
  readonly uri: string;
  readonly mimeType: string;
  readonly bytes?: number;
  readonly width?: number;
  readonly height?: number;
  readonly durationSeconds?: number;
}

/**
 * A reference image or audio file resolved to bytes the adapter can upload,
 * plus the URL form for providers that accept remote URLs.
 */
export interface ResolvedReference {
  readonly role: ReferenceRole;
  readonly kind: 'image' | 'audio';
  readonly mimeType: string;
  readonly bytes?: Uint8Array;
  readonly url?: string;
  readonly dataUri?: string;
  readonly filename?: string;
}

export interface ProviderSubmission {
  readonly providerJobId: string;
  readonly state: 'queued' | 'running' | 'complete';
  readonly progress?: number;
  readonly artifacts?: readonly ProviderArtifact[];
  readonly raw: unknown;
  readonly costUsd?: number;
}

export interface ProviderProgress {
  readonly state: JobState;
  readonly progress?: number;
  readonly providerJobId?: string;
  readonly logs?: readonly string[];
}

export interface ProviderCompletion {
  readonly artifacts: readonly ProviderArtifact[];
  readonly raw: unknown;
  readonly costUsd?: number;
}

export interface ProviderContext {
  readonly secret: string;
  readonly references: readonly ResolvedReference[];
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: number) => void;
  readonly log?: (message: string) => void;
  readonly fetchImpl?: typeof fetch;
}

/**
 * A provider adapter owns exactly one boundary: translating FreeField's
 * provider-neutral request into one upstream API and translating the reply
 * back. It never interprets another provider's payloads, and it never decides
 * which model to use.
 */
export interface GenerationProvider {
  readonly descriptor: ProviderDescriptor;
  submit(
    request: GenerationRequest,
    model: ModelDescriptor,
    context: ProviderContext,
  ): Promise<Result<ProviderSubmission, FreeFieldError>>;
  poll(
    submission: ProviderSubmission,
    model: ModelDescriptor,
    context: ProviderContext,
  ): Promise<Result<ProviderProgress, FreeFieldError>>;
  complete(
    submission: ProviderSubmission,
    model: ModelDescriptor,
    context: ProviderContext,
  ): Promise<Result<ProviderCompletion, FreeFieldError>>;
  validateKey?(context: ProviderContext): Promise<Result<void, FreeFieldError>>;
}
