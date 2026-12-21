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

const FAL_QUEUE_BASE = 'https://queue.fal.run';
const FAL_KEYS_URL = 'https://fal.ai/account/api-keys';

interface FalQueueResponse {
  readonly request_id?: string;
  readonly response_url?: string;
  readonly status_url?: string;
  readonly cancel_url?: string;
  readonly queue_position?: number;
}

interface FalStatusResponse {
  readonly status?: string;
  readonly queue_position?: number;
  readonly logs?: readonly { readonly message?: string; readonly timestamp?: number }[];
  readonly error?: unknown;
  readonly metrics?: unknown;
}

const descriptor = descriptorFor('fal');

/** Look up a built-in provider descriptor by its id. */
function descriptorFor(id: string): ProviderDescriptor {
  const found = BUILT_IN_PROVIDERS.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`The ${id} provider descriptor is missing from BUILT_IN_PROVIDERS.`);
  }
  return found;
}

/**
 * fal.ai queue adapter.
 *
 * Every fal model runs as a queued job: submit returns a request handle, poll
 * watches the status URL, and complete fetches the payload from the response
 * URL once the queue says the work is done.
 */
export function createFalProvider(): GenerationProvider {
  return {
    descriptor,

    async submit(
      request: GenerationRequest,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderSubmission, FreeFieldError>> {
      const input = buildFalInput(request, model, context);
      const url = `${FAL_QUEUE_BASE}/${model.id}`;

      let response;
      try {
        response = await httpJson(
          url,
          {
            method: 'POST',
            headers: {
              Authorization: `Key ${context.secret}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(input),
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('fal', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('fal', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      const body = asQueueResponse(response.body);
      return ok({
        providerJobId: body.request_id ?? '',
        state: 'queued',
        raw: response.body,
      });
    },

    async poll(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderProgress, FreeFieldError>> {
      const handle = asQueueResponse(submission.raw);
      if (handle.status_url === undefined) {
        return err({
          code: 'provider_rejected',
          message: 'The fal queue response did not include a status URL.',
          provider: 'fal',
          recovery: {
            remediation: 'Run the job again so fal hands back a fresh queue handle.',
            retry: 'changed_request',
          },
        });
      }

      let response;
      try {
        response = await httpJson(
          withQuery(handle.status_url, 'logs=1'),
          {
            method: 'GET',
            headers: { Authorization: `Key ${context.secret}` },
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('fal', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('fal', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      const status = asStatusResponse(response.body);
      const logs = (status.logs ?? [])
        .map((entry) => entry.message)
        .filter((message): message is string => typeof message === 'string');

      if (hasError(status.error)) {
        const detail = providerMessage(bodyText(status.error));
        return err({
          code: 'provider_rejected',
          message: 'fal reported an error for this job.',
          provider: 'fal',
          ...(detail !== undefined ? { providerMessage: detail } : {}),
          recovery: {
            remediation: 'Change the prompt or the options and run the job again.',
            retry: 'changed_request',
          },
        });
      }

      switch (status.status) {
        case 'IN_QUEUE':
          return ok({
            state: 'queued',
            progress: 0,
            providerJobId: submission.providerJobId,
            logs,
          });
        case 'COMPLETED':
          return ok({
            state: 'succeeded',
            progress: 1,
            providerJobId: submission.providerJobId,
            logs,
          });
        case 'IN_PROGRESS':
          return ok({
            state: 'running',
            providerJobId: submission.providerJobId,
            logs,
          });
        default:
          context.log?.('fal returned an unknown queue status, treating the job as still running.');
          return ok({
            state: 'running',
            providerJobId: submission.providerJobId,
            logs,
          });
      }
    },

    async complete(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderCompletion, FreeFieldError>> {
      const handle = asQueueResponse(submission.raw);
      if (handle.response_url === undefined) {
        return err({
          code: 'provider_rejected',
          message: 'The fal queue response did not include a response URL.',
          provider: 'fal',
          recovery: {
            remediation: 'Run the job again so fal hands back a fresh queue handle.',
            retry: 'changed_request',
          },
        });
      }

      let response;
      try {
        response = await httpJson(
          handle.response_url,
          {
            method: 'GET',
            headers: { Authorization: `Key ${context.secret}` },
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('fal', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('fal', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      return ok({
        artifacts: falArtifacts(response.body),
        raw: response.body,
      });
    },

    async validateKey(context: ProviderContext): Promise<Result<void, FreeFieldError>> {
      let response;
      try {
        response = await httpJson(
          FAL_KEYS_URL,
          {
            method: 'GET',
            headers: { Authorization: `Key ${context.secret}` },
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('fal', cause));
      }

      if (response.ok) {
        return ok(undefined);
      }
      return err(
        mapHttpError('fal', response.status, bodyText(response.body), response.retryAfterSeconds),
      );
    },
  };
}

export const falProvider: GenerationProvider = createFalProvider();

/**
 * Translate a FreeField request into the input object fal expects.
 *
 * References are grouped by the field fal names for that role, and `extra`
 * is spread last so a caller can override any field on purpose.
 */
function buildFalInput(
  request: GenerationRequest,
  model: ModelDescriptor,
  context: ProviderContext,
): Record<string, unknown> {
  const input: Record<string, unknown> = {
    prompt: foldCamera(request.prompt, request.camera),
  };

  if (request.negativePrompt !== undefined && model.capabilities.supportsNegativePrompt) {
    input.negative_prompt = request.negativePrompt;
  }
  if (request.seed !== undefined && model.capabilities.supportsSeed) {
    input.seed = request.seed;
  }
  if (request.durationSeconds !== undefined) {
    input.duration = isKling(model) ? String(request.durationSeconds) : request.durationSeconds;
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

  const buckets: Record<'image_url' | 'tail_image_url' | 'audio_url', string[]> = {
    image_url: [],
    tail_image_url: [],
    audio_url: [],
  };
  for (const reference of context.references) {
    const uri = reference.dataUri ?? reference.url;
    if (uri === undefined) {
      continue;
    }
    if (reference.kind === 'audio' || reference.role === 'audio') {
      buckets.audio_url.push(uri);
    } else if (reference.role === 'last_frame') {
      buckets.tail_image_url.push(uri);
    } else {
      buckets.image_url.push(uri);
    }
  }
  for (const [field, values] of Object.entries(buckets)) {
    if (values.length === 1) {
      input[field] = values[0];
    } else if (values.length > 1) {
      input[field] = values;
    }
  }

  return { ...input, ...(request.extra ?? {}) };
}

/**
 * No fal model in the catalogue exposes a structured camera field, so the
 * camera direction is written into the prompt as plain language.
 */
function foldCamera(prompt: string, camera: GenerationRequest['camera']): string {
  if (camera === undefined) {
    return prompt;
  }
  const parts: string[] = [];
  if (camera.movement !== undefined) {
    parts.push(`camera movement: ${camera.movement}`);
  }
  if (camera.lens !== undefined) {
    parts.push(`lens: ${camera.lens}`);
  }
  if (camera.framing !== undefined) {
    parts.push(`framing: ${camera.framing}`);
  }
  if (parts.length === 0) {
    return prompt;
  }
  return `${prompt} ${parts.join(', ')}`;
}

function isKling(model: ModelDescriptor): boolean {
  return model.family === 'kling' || model.id.includes('kling');
}

/** Pull the media fal produced out of a model payload. */
function falArtifacts(payload: unknown): readonly ProviderArtifact[] {
  const artifacts: ProviderArtifact[] = [];
  if (!isRecord(payload)) {
    return artifacts;
  }

  const images = payload.images;
  if (Array.isArray(images)) {
    for (const image of images) {
      const url = readString(image, 'url');
      if (url === undefined) {
        continue;
      }
      artifacts.push({
        kind: 'image',
        uri: url,
        mimeType: readString(image, 'content_type') ?? 'image/png',
        width: readNumber(image, 'width'),
        height: readNumber(image, 'height'),
      });
    }
  }

  const videos = payload.videos;
  if (Array.isArray(videos)) {
    for (const video of videos) {
      const url = readString(video, 'url');
      if (url === undefined) {
        continue;
      }
      artifacts.push({
        kind: 'video',
        uri: url,
        mimeType: readString(video, 'content_type') ?? 'video/mp4',
        width: readNumber(video, 'width'),
        height: readNumber(video, 'height'),
        durationSeconds: readNumber(video, 'duration'),
      });
    }
  }

  const audio = payload.audio;
  if (isRecord(audio)) {
    const url = readString(audio, 'url');
    if (url !== undefined) {
      artifacts.push({
        kind: 'audio',
        uri: url,
        mimeType: readString(audio, 'content_type') ?? 'audio/mpeg',
      });
    }
  }

  const singleImage = payload.image;
  if (isRecord(singleImage)) {
    const url = readString(singleImage, 'url');
    if (url !== undefined) {
      artifacts.push({
        kind: 'image',
        uri: url,
        mimeType: readString(singleImage, 'content_type') ?? 'image/png',
        width: readNumber(singleImage, 'width'),
        height: readNumber(singleImage, 'height'),
      });
    }
  }

  const singleVideo = payload.video;
  if (isRecord(singleVideo)) {
    const url = readString(singleVideo, 'url');
    if (url !== undefined) {
      artifacts.push({
        kind: 'video',
        uri: url,
        mimeType: readString(singleVideo, 'content_type') ?? 'video/mp4',
        width: readNumber(singleVideo, 'width'),
        height: readNumber(singleVideo, 'height'),
        durationSeconds: readNumber(singleVideo, 'duration'),
      });
    }
  }

  return artifacts;
}

function asQueueResponse(value: unknown): FalQueueResponse {
  return isRecord(value) ? (value as FalQueueResponse) : {};
}

function asStatusResponse(value: unknown): FalStatusResponse {
  return isRecord(value) ? (value as FalStatusResponse) : {};
}

/** True when fal reported an actual problem rather than an empty error slot. */
function hasError(value: unknown): boolean {
  if (value === undefined || value === null) {
    return false;
  }
  if (typeof value === 'string') {
    return value.length > 0;
  }
  if (isRecord(value)) {
    return Object.keys(value).length > 0;
  }
  return true;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const found = value[key];
  return typeof found === 'string' && found.length > 0 ? found : undefined;
}

function readNumber(value: unknown, key: string): number | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const found = value[key];
  return typeof found === 'number' && Number.isFinite(found) ? found : undefined;
}

function withQuery(url: string, query: string): string {
  return url.includes('?') ? `${url}&${query}` : `${url}?${query}`;
}
