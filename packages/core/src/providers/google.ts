import { err, ok } from '../domain/index.js';
import type {
  FreeFieldError,
  GenerationRequest,
  ModelDescriptor,
  ProviderDescriptor,
  Result,
} from '../domain/index.js';
import { BUILT_IN_PROVIDERS } from './catalog.js';
import type {
  GenerationProvider,
  ProviderArtifact,
  ProviderCompletion,
  ProviderContext,
  ProviderProgress,
  ProviderSubmission,
  ResolvedReference,
} from './provider.js';
import {
  bodyText,
  httpJson,
  mapHttpError,
  networkError,
  providerMessage,
} from './http.js';

const GOOGLE_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const GOOGLE_MODELS_URL = `${GOOGLE_BASE}/models`;

interface GoogleVideoRaw {
  readonly name: string;
  readonly aspectRatio?: string;
  readonly durationSeconds?: number;
}

interface GoogleOperation {
  readonly done?: boolean;
  readonly response?: {
    readonly generateVideoResponse?: {
      readonly generatedSamples?: readonly {
        readonly video?: { readonly uri?: string };
      }[];
    };
  };
  readonly error?: { readonly message?: string };
}

const descriptor = descriptorFor('google');

/** Look up a built-in provider descriptor by its id. */
function descriptorFor(id: string): ProviderDescriptor {
  const found = BUILT_IN_PROVIDERS.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`The ${id} provider descriptor is missing from BUILT_IN_PROVIDERS.`);
  }
  return found;
}

/**
 * Google Gemini adapter.
 *
 * Image models answer in one round trip through generateContent. Video models
 * run as a long running operation: submit starts it, poll watches it, and
 * complete downloads the finished samples.
 */
export function createGoogleProvider(): GenerationProvider {
  return {
    descriptor,

    async submit(
      request: GenerationRequest,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderSubmission, FreeFieldError>> {
      if (isVideoModel(model)) {
        return submitVideo(request, model, context);
      }
      return submitImage(request, model, context);
    },

    async poll(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderProgress, FreeFieldError>> {
      if (!isVideoModel(model)) {
        return ok({
          state: 'succeeded',
          progress: 1,
          providerJobId: submission.providerJobId,
        });
      }

      const raw = asVideoRaw(submission.raw);
      if (raw.name.length === 0) {
        return err({
          code: 'provider_rejected',
          message: 'The Google operation did not include an operation name.',
          provider: 'google',
          recovery: {
            remediation: 'Run the job again so Google hands back a fresh operation name.',
            retry: 'changed_request',
          },
        });
      }

      let response;
      try {
        response = await httpJson(
          operationUrl(raw.name, context.secret),
          {
            method: 'GET',
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('google', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('google', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      const operation = asOperation(response.body);
      if (operation.error !== undefined) {
        const detail = providerMessage(bodyText(operation.error));
        return err({
          code: 'provider_rejected',
          message: 'Google reported an error for this operation.',
          provider: 'google',
          ...(detail !== undefined ? { providerMessage: detail } : {}),
          recovery: {
            remediation: 'Change the prompt or the options and run the job again.',
            retry: 'changed_request',
          },
        });
      }

      if (operation.done === true) {
        return ok({
          state: 'succeeded',
          progress: 1,
          providerJobId: submission.providerJobId,
        });
      }

      return ok({
        state: 'running',
        providerJobId: submission.providerJobId,
      });
    },

    async complete(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderCompletion, FreeFieldError>> {
      if (!isVideoModel(model)) {
        return ok({
          artifacts: readStoredArtifacts(submission),
          raw: submission.raw,
        });
      }

      const raw = asVideoRaw(submission.raw);
      if (raw.name.length === 0) {
        return err({
          code: 'provider_rejected',
          message: 'The Google operation did not include an operation name.',
          provider: 'google',
          recovery: {
            remediation: 'Run the job again so Google hands back a fresh operation name.',
            retry: 'changed_request',
          },
        });
      }

      let response;
      try {
        response = await httpJson(
          operationUrl(raw.name, context.secret),
          {
            method: 'GET',
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('google', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('google', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      const operation = asOperation(response.body);
      if (operation.error !== undefined) {
        const detail = providerMessage(bodyText(operation.error));
        return err({
          code: 'provider_rejected',
          message: 'Google reported an error for this operation.',
          provider: 'google',
          ...(detail !== undefined ? { providerMessage: detail } : {}),
          recovery: {
            remediation: 'Change the prompt or the options and run the job again.',
            retry: 'changed_request',
          },
        });
      }

      const samples = operation.response?.generateVideoResponse?.generatedSamples ?? [];
      const artifacts: ProviderArtifact[] = [];
      for (const sample of samples) {
        const uri = sample.video?.uri;
        if (uri === undefined) {
          continue;
        }
        artifacts.push(await downloadSample(uri, raw, context));
      }

      return ok({
        artifacts,
        raw: response.body,
      });
    },

    async validateKey(context: ProviderContext): Promise<Result<void, FreeFieldError>> {
      let response;
      try {
        response = await httpJson(
          `${GOOGLE_MODELS_URL}?key=${encodeURIComponent(context.secret)}`,
          {
            method: 'GET',
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('google', cause));
      }

      if (response.ok) {
        return ok(undefined);
      }
      return err(
        mapHttpError('google', response.status, bodyText(response.body), response.retryAfterSeconds),
      );
    },
  };
}

export const googleProvider: GenerationProvider = createGoogleProvider();

/** Start a Veo video operation. */
async function submitImage(
  request: GenerationRequest,
  model: ModelDescriptor,
  context: ProviderContext,
): Promise<Result<ProviderSubmission, FreeFieldError>> {
  const parts: unknown[] = [{ text: request.prompt }];
  for (const reference of context.references) {
    if (reference.kind !== 'image') {
      continue;
    }
    if (reference.bytes === undefined) {
      context.log?.('Skipped an image reference for Google because it has no bytes to upload.');
      continue;
    }
    parts.push({
      inlineData: {
        mimeType: reference.mimeType,
        data: Buffer.from(reference.bytes).toString('base64'),
      },
    });
  }

  let response;
  try {
    response = await httpJson(
      `${GOOGLE_BASE}/models/${model.id}:generateContent?key=${encodeURIComponent(context.secret)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { responseModalities: ['IMAGE'] },
        }),
        ...(context.signal !== undefined ? { signal: context.signal } : {}),
      },
      context.fetchImpl ?? globalThis.fetch,
    );
  } catch (cause) {
    return err(networkError('google', cause));
  }

  if (!response.ok) {
    return err(
      mapHttpError('google', response.status, bodyText(response.body), response.retryAfterSeconds),
    );
  }

  const artifacts = readImageArtifacts(response.body);
  return ok({
    providerJobId: `${model.id}:generateContent`,
    state: 'complete',
    artifacts,
    raw: { artifacts },
  });
}

/** Start a Veo video operation. */
async function submitVideo(
  request: GenerationRequest,
  model: ModelDescriptor,
  context: ProviderContext,
): Promise<Result<ProviderSubmission, FreeFieldError>> {
  const parameters: Record<string, unknown> = {};
  if (request.aspectRatio !== undefined) {
    parameters.aspectRatio = request.aspectRatio;
  }
  if (request.durationSeconds !== undefined) {
    parameters.durationSeconds = request.durationSeconds;
  }
  if (request.negativePrompt !== undefined) {
    parameters.negativePrompt = request.negativePrompt;
  }
  Object.assign(parameters, request.extra ?? {});

  let response;
  try {
    response = await httpJson(
      `${GOOGLE_BASE}/models/${model.id}:predictLongRunning?key=${encodeURIComponent(context.secret)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt: request.prompt }],
          parameters,
        }),
        ...(context.signal !== undefined ? { signal: context.signal } : {}),
      },
      context.fetchImpl ?? globalThis.fetch,
    );
  } catch (cause) {
    return err(networkError('google', cause));
  }

  if (!response.ok) {
    return err(
      mapHttpError('google', response.status, bodyText(response.body), response.retryAfterSeconds),
    );
  }

  const name = readString(response.body, 'name') ?? '';
  const raw: GoogleVideoRaw = {
    name,
    ...(request.aspectRatio !== undefined ? { aspectRatio: request.aspectRatio } : {}),
    ...(request.durationSeconds !== undefined ? { durationSeconds: request.durationSeconds } : {}),
  };

  return ok({
    providerJobId: name,
    state: 'running',
    raw,
  });
}

/**
 * Download one finished video sample.
 *
 * Google hands back a URI rather than the bytes, so the bytes are fetched
 * here. When that fetch fails the raw URI is still a usable artifact.
 */
async function downloadSample(
  uri: string,
  raw: GoogleVideoRaw,
  context: ProviderContext,
): Promise<ProviderArtifact> {
  try {
    const response = await (context.fetchImpl ?? globalThis.fetch)(uri, {
      method: 'GET',
      headers: { 'x-goog-api-key': context.secret },
      ...(context.signal !== undefined ? { signal: context.signal } : {}),
    });
    if (!response.ok) {
      return {
        kind: 'video',
        uri,
        mimeType: 'video/mp4',
        ...(raw.durationSeconds !== undefined ? { durationSeconds: raw.durationSeconds } : {}),
      };
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    return {
      kind: 'video',
      uri: `data:video/mp4;base64,${bytes.toString('base64')}`,
      mimeType: 'video/mp4',
      bytes: bytes.byteLength,
      ...(raw.durationSeconds !== undefined ? { durationSeconds: raw.durationSeconds } : {}),
    };
  } catch {
    return {
      kind: 'video',
      uri,
      mimeType: 'video/mp4',
      ...(raw.durationSeconds !== undefined ? { durationSeconds: raw.durationSeconds } : {}),
    };
  }
}

/** Pull the generated images out of a Gemini reply. */
function readImageArtifacts(body: unknown): readonly ProviderArtifact[] {
  const artifacts: ProviderArtifact[] = [];
  if (!isRecord(body)) {
    return artifacts;
  }
  const candidates = body.candidates;
  if (!Array.isArray(candidates)) {
    return artifacts;
  }
  for (const candidate of candidates) {
    if (!isRecord(candidate)) {
      continue;
    }
    const content = candidate.content;
    if (!isRecord(content)) {
      continue;
    }
    const parts = content.parts;
    if (!Array.isArray(parts)) {
      continue;
    }
    for (const part of parts) {
      if (!isRecord(part)) {
        continue;
      }
      const inline = part.inlineData;
      if (!isRecord(inline)) {
        continue;
      }
      const data = inline.data;
      if (typeof data !== 'string' || data.length === 0) {
        continue;
      }
      const mimeType =
        typeof inline.mimeType === 'string' && inline.mimeType.length > 0
          ? inline.mimeType
          : 'image/png';
      artifacts.push({
        kind: 'image',
        uri: `data:${mimeType};base64,${data}`,
        mimeType,
      });
    }
  }
  return artifacts;
}

/** The artifacts kept on the submission, however they were stored. */
function readStoredArtifacts(submission: ProviderSubmission): readonly ProviderArtifact[] {
  if (submission.artifacts !== undefined && submission.artifacts.length > 0) {
    return submission.artifacts;
  }
  const raw = submission.raw;
  if (isRecord(raw) && Array.isArray(raw.artifacts)) {
    return raw.artifacts as ProviderArtifact[];
  }
  return [];
}

function isVideoModel(model: ModelDescriptor): boolean {
  return model.id.startsWith('veo');
}

/** The operation URL for a long running Google operation. */
function operationUrl(name: string, secret: string): string {
  return `${GOOGLE_BASE}/${name}?key=${encodeURIComponent(secret)}`;
}

function asVideoRaw(value: unknown): GoogleVideoRaw {
  if (!isRecord(value)) {
    return { name: '' };
  }
  const name = typeof value.name === 'string' ? value.name : '';
  const aspectRatio = typeof value.aspectRatio === 'string' ? value.aspectRatio : undefined;
  const durationSeconds =
    typeof value.durationSeconds === 'number' && Number.isFinite(value.durationSeconds)
      ? value.durationSeconds
      : undefined;
  return {
    name,
    ...(aspectRatio !== undefined ? { aspectRatio } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
  };
}

function asOperation(value: unknown): GoogleOperation {
  return isRecord(value) ? (value as GoogleOperation) : {};
}

function readString(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const found = value[key];
  return typeof found === 'string' && found.length > 0 ? found : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
