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
} from './http.js';

const OPENAI_BASE = 'https://api.openai.com/v1';
const OPENAI_MODELS_URL = `${OPENAI_BASE}/models`;
const OPENAI_GENERATIONS_URL = `${OPENAI_BASE}/images/generations`;
const OPENAI_EDITS_URL = `${OPENAI_BASE}/images/edits`;

type OpenAiSize = '1024x1024' | '1536x1024' | '1024x1536';

const descriptor = descriptorFor('openai');

/** Look up a built-in provider descriptor by its id. */
function descriptorFor(id: string): ProviderDescriptor {
  const found = BUILT_IN_PROVIDERS.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`The ${id} provider descriptor is missing from BUILT_IN_PROVIDERS.`);
  }
  return found;
}

/**
 * OpenAI image adapter.
 *
 * OpenAI retired the Videos API and the Sora models on 24 September 2026, so
 * this adapter only speaks the images endpoints. A request that carries
 * reference images goes to the edits endpoint instead of generations.
 */
export function createOpenaiProvider(): GenerationProvider {
  return {
    descriptor,

    async submit(
      request: GenerationRequest,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderSubmission, FreeFieldError>> {
      const size = resolveSize(request);
      const images = context.references.filter((reference) => reference.kind === 'image');

      let response;
      try {
        if (images.length > 0) {
          response = await httpJson(
            OPENAI_EDITS_URL,
            buildEditBody(request, model, size, images, context),
            context.fetchImpl ?? globalThis.fetch,
          );
        } else {
          response = await httpJson(
            OPENAI_GENERATIONS_URL,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${context.secret}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                model: model.id,
                prompt: request.prompt,
                n: 1,
                size,
              }),
              ...(context.signal !== undefined ? { signal: context.signal } : {}),
            },
            context.fetchImpl ?? globalThis.fetch,
          );
        }
      } catch (cause) {
        return err(networkError('openai', cause));
      }

      if (!response.ok) {
        return err(
          mapHttpError('openai', response.status, bodyText(response.body), response.retryAfterSeconds),
        );
      }

      const artifacts = readArtifacts(response.body);
      return ok({
        providerJobId: 'openai-images',
        state: 'complete',
        artifacts,
        raw: { artifacts },
      });
    },

    async poll(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderProgress, FreeFieldError>> {
      // The images endpoints answer in one round trip, so there is never a
      // job to poll.
      return ok({
        state: 'succeeded',
        progress: 1,
        providerJobId: submission.providerJobId,
      });
    },

    async complete(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderCompletion, FreeFieldError>> {
      return ok({
        artifacts: readStoredArtifacts(submission),
        raw: submission.raw,
      });
    },

    async validateKey(context: ProviderContext): Promise<Result<void, FreeFieldError>> {
      let response;
      try {
        response = await httpJson(
          OPENAI_MODELS_URL,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${context.secret}` },
            ...(context.signal !== undefined ? { signal: context.signal } : {}),
          },
          context.fetchImpl ?? globalThis.fetch,
        );
      } catch (cause) {
        return err(networkError('openai', cause));
      }

      if (response.ok) {
        return ok(undefined);
      }
      return err(
        mapHttpError('openai', response.status, bodyText(response.body), response.retryAfterSeconds),
      );
    },
  };
}

export const openaiProvider: GenerationProvider = createOpenaiProvider();

/**
 * Build the multipart body for the edits endpoint.
 *
 * One file part per reference image, plus the plain text fields the endpoint
 * expects. The content type is left to fetch so it can set the boundary.
 */
function buildEditBody(
  request: GenerationRequest,
  model: ModelDescriptor,
  size: OpenAiSize,
  images: readonly ResolvedReference[],
  context: ProviderContext,
): RequestInit {
  const form = new FormData();
  form.append('model', model.id);
  form.append('prompt', request.prompt);
  form.append('size', size);
  for (const image of images) {
    if (image.bytes === undefined) {
      continue;
    }
    const blob = new Blob([image.bytes], { type: image.mimeType });
    form.append('image', blob, image.filename ?? 'reference.png');
  }
  return {
    method: 'POST',
    headers: { Authorization: `Bearer ${context.secret}` },
    body: form,
    ...(context.signal !== undefined ? { signal: context.signal } : {}),
  };
}

/** Read the image list out of an OpenAI reply. */
function readArtifacts(body: unknown): readonly ProviderArtifact[] {
  const artifacts: ProviderArtifact[] = [];
  if (!isRecord(body)) {
    return artifacts;
  }
  const data = body.data;
  if (!Array.isArray(data)) {
    return artifacts;
  }
  for (const item of data) {
    if (!isRecord(item)) {
      continue;
    }
    const b64 = item.b64_json;
    if (typeof b64 === 'string' && b64.length > 0) {
      artifacts.push({
        kind: 'image',
        uri: `data:image/png;base64,${b64}`,
        mimeType: 'image/png',
      });
      continue;
    }
    const url = item.url;
    if (typeof url === 'string' && url.length > 0) {
      artifacts.push({
        kind: 'image',
        uri: url,
        mimeType: 'image/png',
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

/**
 * Map the request onto one of the three sizes the images endpoint accepts.
 *
 * A named resolution decides the size directly; otherwise the aspect ratio
 * picks between the square, landscape and portrait shapes.
 */
function resolveSize(request: GenerationRequest): OpenAiSize {
  if (request.resolution === '1024') {
    return '1024x1024';
  }
  if (isPortrait(request.aspectRatio)) {
    return '1024x1536';
  }
  if (isLandscape(request.aspectRatio)) {
    return '1536x1024';
  }
  // The square is the only square size the endpoint offers.
  return '1024x1024';
}

function isPortrait(aspectRatio: GenerationRequest['aspectRatio']): boolean {
  switch (aspectRatio) {
    case '2:3':
    case '3:4':
    case '4:5':
    case '9:16':
    case '9:21':
      return true;
    default:
      return false;
  }
}

function isLandscape(aspectRatio: GenerationRequest['aspectRatio']): boolean {
  switch (aspectRatio) {
    case '3:2':
    case '4:3':
    case '5:4':
    case '16:9':
    case '21:9':
      return true;
    default:
      return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
