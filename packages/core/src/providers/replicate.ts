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
} from './provider.js';
import {
  bodyText,
  httpJson,
  mapHttpError,
  networkError,
  providerMessage,
} from './http.js';

const REPLICATE_BASE = 'https://api.replicate.com/v1';
const REPLICATE_ACCOUNT_URL = `${REPLICATE_BASE}/account`;

interface ReplicatePrediction {
  readonly id?: string;
  readonly status?: string;
  readonly output?: unknown;
  readonly error?: unknown;
  readonly urls?: {
    readonly get?: string;
    readonly cancel?: string;
  };
}

const descriptor = descriptorFor('replicate');

/** Look up a built-in provider descriptor by its id. */
function descriptorFor(id: string): ProviderDescriptor {
  const found = BUILT_IN_PROVIDERS.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`The ${id} provider descriptor is missing from BUILT_IN_PROVIDERS.`);
  }
  return found;
}

/**
 * Replicate adapter.
 *
 * A Replicate model id is `owner/name` for a published model, or
 * `owner/name:version` when the studio pins a specific version. The pinned
 * form posts to the version endpoint instead of the model endpoint.
 */
export function createReplicateProvider(): GenerationProvider {
  return {
    descriptor,

    async submit(
      request: GenerationRequest,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderSubmission, FreeFieldError>> {
      const input = buildReplicateInput(request, model, context);
      const version = versionOf(model.id);
      const url =
        version === undefined
          ? `${REPLICATE_BASE}/models/${model.id}/predictions`
          : `${REPLICATE_BASE}/predictions`;
      const body: Record<string, unknown> =
        version === undefined ? { input } : { version, input };

      let response;
      try {
        response = await httpJson(
          url,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${context.secret}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(body),
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('replicate', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('replicate', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      const prediction = asPrediction(response.body);
      if (prediction.status === 'failed' || prediction.status === 'canceled') {
        return err(rejectedError('replicate', prediction));
      }
      if (prediction.status === 'succeeded') {
        return ok({
          providerJobId: prediction.id ?? '',
          state: 'complete',
          artifacts: replicateArtifacts(prediction.output, model),
          raw: response.body,
        });
      }

      return ok({
        providerJobId: prediction.id ?? '',
        state: prediction.status === 'processing' ? 'running' : 'queued',
        raw: response.body,
      });
    },

    async poll(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderProgress, FreeFieldError>> {
      const prediction = asPrediction(submission.raw);
      const statusUrl = prediction.urls?.get;
      if (statusUrl === undefined) {
        return err({
          code: 'provider_rejected',
          message: 'The Replicate prediction did not include a status URL.',
          provider: 'replicate',
          recovery: {
            remediation: 'Run the job again so Replicate hands back a fresh prediction.',
            retry: 'changed_request',
          },
        });
      }

      let response;
      try {
        response = await httpJson(
          statusUrl,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${context.secret}` },
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('replicate', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('replicate', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      const latest = asPrediction(response.body);
      if (latest.status === 'failed' || latest.status === 'canceled') {
        return err(rejectedError('replicate', latest));
      }

      switch (latest.status) {
        case 'starting':
          return ok({
            state: 'queued',
            progress: 0,
            providerJobId: latest.id ?? submission.providerJobId,
          });
        case 'succeeded':
          return ok({
            state: 'succeeded',
            progress: 1,
            providerJobId: latest.id ?? submission.providerJobId,
          });
        case 'processing':
          return ok({
            state: 'running',
            providerJobId: latest.id ?? submission.providerJobId,
          });
        default:
          context.log?.('Replicate returned an unknown prediction status, treating the job as still running.');
          return ok({
            state: 'running',
            providerJobId: latest.id ?? submission.providerJobId,
          });
      }
    },

    async complete(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderCompletion, FreeFieldError>> {
      const stored = asPrediction(submission.raw);
      let output = stored.output;
      let raw: unknown = submission.raw;

      if (output === undefined || output === null) {
        const statusUrl = stored.urls?.get;
        if (statusUrl === undefined) {
          return err({
            code: 'provider_rejected',
            message: 'The Replicate prediction did not include a status URL.',
            provider: 'replicate',
            recovery: {
              remediation: 'Run the job again so Replicate hands back a fresh prediction.',
              retry: 'changed_request',
            },
          });
        }

        let response;
        try {
          response = await httpJson(
            statusUrl,
            {
              method: 'GET',
              headers: { Authorization: `Bearer ${context.secret}` },
              ...(context.signal !== undefined ? { signal: context.signal } : {}),
            },
            context.fetchImpl ?? globalThis.fetch,
          );
        } catch (cause) {
          return err(networkError('replicate', cause));
        }

        if (!response.ok) {
          return err(
            mapHttpError('replicate', response.status, bodyText(response.body), response.retryAfterSeconds),
          );
        }

        const latest = asPrediction(response.body);
        if (latest.status === 'failed' || latest.status === 'canceled') {
          return err(rejectedError('replicate', latest));
        }
        output = latest.output;
        raw = response.body;
      }

      return ok({
        artifacts: replicateArtifacts(output, model),
        raw,
      });
    },

    async validateKey(context: ProviderContext): Promise<Result<void, FreeFieldError>> {
      let response;
      try {
        response = await httpJson(
          REPLICATE_ACCOUNT_URL,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${context.secret}` },
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('replicate', cause));
      }

      if (response.ok) {
        return ok(undefined);
      }
      return err(
        mapHttpError('replicate', response.status, bodyText(response.body), response.retryAfterSeconds),
      );
    },
  };
}

export const replicateProvider: GenerationProvider = createReplicateProvider();

/**
 * Translate a FreeField request into the input object Replicate expects.
 *
 * `extra` is spread last so a caller can override any field on purpose.
 */
function buildReplicateInput(
  request: GenerationRequest,
  model: ModelDescriptor,
  context: ProviderContext,
): Record<string, unknown> {
  const input: Record<string, unknown> = { prompt: request.prompt };

  if (request.negativePrompt !== undefined && model.capabilities.supportsNegativePrompt) {
    input.negative_prompt = request.negativePrompt;
  }
  if (request.seed !== undefined && model.capabilities.supportsSeed) {
    input.seed = request.seed;
  }
  if (request.durationSeconds !== undefined && model.capabilities.durations.length > 0) {
    input.duration = request.durationSeconds;
  }
  if (request.aspectRatio !== undefined) {
    input.aspect_ratio = request.aspectRatio;
  }
  if (request.resolution !== undefined) {
    input.resolution = request.resolution;
  }
  if (request.style !== undefined) {
    input.style = request.style;
  }

  const firstImage = context.references.find((reference) => reference.kind === 'image');
  if (firstImage !== undefined) {
    const uri = firstImage.dataUri ?? firstImage.url;
    if (uri !== undefined) {
      input.input_image = uri;
    }
  }

  return { ...input, ...(request.extra ?? {}) };
}

/** The version part of an `owner/name:version` model id. */
function versionOf(modelId: string): string | undefined {
  const separator = modelId.indexOf(':');
  if (separator === -1) {
    return undefined;
  }
  const version = modelId.slice(separator + 1);
  return version.length > 0 ? version : undefined;
}

/**
 * Normalise a Replicate output into a list of artifact URLs.
 *
 * Replicate returns a bare string for a single file, a list of strings for
 * several files, a list of objects for structured models, and a single object
 * for some older models.
 */
function replicateArtifacts(
  output: unknown,
  model: ModelDescriptor,
): readonly ProviderArtifact[] {
  const kind = model.modality === 'video' ? 'video' : 'image';
  const mimeType = kind === 'video' ? 'video/mp4' : 'image/png';
  return outputUrls(output).map((uri) => ({
    kind,
    uri,
    mimeType,
  }));
}

function outputUrls(output: unknown): readonly string[] {
  if (typeof output === 'string') {
    return output.length > 0 ? [output] : [];
  }
  if (Array.isArray(output)) {
    const urls: string[] = [];
    for (const item of output) {
      if (typeof item === 'string') {
        if (item.length > 0) {
          urls.push(item);
        }
        continue;
      }
      const found = firstUrlField(item, ['url', 'image', 'video', 'output']);
      if (found !== undefined) {
        urls.push(found);
      }
    }
    return urls;
  }
  if (isRecord(output)) {
    const found = firstUrlField(output, ['url', 'image', 'video']);
    return found === undefined ? [] : [found];
  }
  return [];
}

function firstUrlField(value: unknown, keys: readonly string[]): string | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  for (const key of keys) {
    const found = value[key];
    if (typeof found === 'string' && found.length > 0) {
      return found;
    }
  }
  return undefined;
}

function rejectedError(provider: string, prediction: ReplicatePrediction): FreeFieldError {
  const detail = providerMessage(bodyText(prediction.error));
  return {
    code: 'provider_rejected',
    message: `Replicate reported the prediction as ${prediction.status ?? 'failed'}.`,
    provider,
    ...(detail !== undefined ? { providerMessage: detail } : {}),
    recovery: {
      remediation: 'Change the prompt or the options and run the job again.',
      retry: 'changed_request',
    },
  };
}

function asPrediction(value: unknown): ReplicatePrediction {
  return isRecord(value) ? (value as ReplicatePrediction) : {};
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
