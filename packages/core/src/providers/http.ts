import type { FreeFieldError } from '../domain/index.js';

/**
 * Shared HTTP helpers.
 *
 * Nothing in this file knows what a provider is. It only knows how to talk
 * to an HTTP endpoint, how to read its reply, and how to turn a reply the
 * provider did not like into an error that carries its own remediation.
 */

/** The outcome of one JSON-or-text HTTP exchange. */
export interface HttpJsonResult {
  readonly status: number;
  readonly ok: boolean;
  /** Parsed JSON when the reply was JSON, otherwise the raw response text. */
  readonly body: unknown;
  /** Seconds to wait, taken from a Retry-After header when the provider sent one. */
  readonly retryAfterSeconds?: number;
}

/** Longest provider message kept inside an error. */
const MAX_PROVIDER_MESSAGE = 300;

/**
 * Perform one HTTP exchange and read the reply as JSON when possible.
 *
 * The reply body is handed back untouched apart from the JSON parse: a
 * provider that answers with HTML still produces a readable body instead of
 * throwing.
 */
export async function httpJson(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<HttpJsonResult> {
  const response = await fetchImpl(url, init);
  const text = await response.text();
  const retryAfterSeconds = parseRetryAfter(response.headers);
  return {
    status: response.status,
    ok: response.ok,
    body: parseBody(text),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

/**
 * Turn an unhappy HTTP status into the error variant that describes it.
 *
 * Each variant names the next action in plain words, because the operator
 * reading the message is the only one who can fix it.
 */
export function mapHttpError(
  provider: string,
  status: number,
  bodyText: string,
  retryAfterSeconds?: number,
): FreeFieldError {
  const detail = providerMessage(bodyText);

  if (status === 401 || status === 403) {
    return {
      code: 'credential_rejected',
      message: `The provider rejected the key with HTTP ${status}.`,
      provider,
      status,
      recovery: {
        remediation: 'The key was rejected by the provider. Create a fresh key and store it again.',
        retry: 'changed_request',
      },
    };
  }

  if (status === 404) {
    return {
      code: 'provider_rejected',
      message: `The provider has no endpoint or model for this request (HTTP 404).`,
      provider,
      status,
      ...(detail !== undefined ? { providerMessage: detail } : {}),
      recovery: {
        remediation: 'Check the model and endpoint in the provider dashboard, then run the job again.',
        retry: 'changed_request',
      },
    };
  }

  if (status === 429) {
    return {
      code: 'provider_rate_limited',
      message: 'The provider is rate limiting this key.',
      provider,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      recovery: {
        remediation: 'Wait for the rate limit to clear, then run the job again.',
        retry: 'idempotent',
      },
    };
  }

  if (status === 408 || status === 504) {
    return {
      code: 'provider_timeout',
      message: `The provider did not answer in time (HTTP ${status}).`,
      provider,
      elapsedMs: 0,
      recovery: {
        remediation: 'Wait a moment and run the job again, the provider was slow to answer.',
        retry: 'idempotent',
      },
    };
  }

  if (status >= 500) {
    return {
      code: 'provider_unavailable',
      message: `The provider is having trouble right now (HTTP ${status}).`,
      provider,
      status,
      recovery: {
        remediation: 'Wait a moment and run the job again, the provider is failing on its side.',
        retry: 'idempotent',
      },
    };
  }

  return {
    code: 'provider_rejected',
    message: `The provider refused the request (HTTP ${status}).`,
    provider,
    status,
    ...(detail !== undefined ? { providerMessage: detail } : {}),
    recovery: {
      remediation: 'Change the request and run the job again, the provider rejected it as written.',
      retry: 'changed_request',
    },
  };
}

/**
 * Turn a transport failure into an error.
 *
 * The cause text is deliberately left out: a transport error can quote the
 * request URL, and the request URL can carry the key.
 */
export function networkError(provider: string, cause: unknown): FreeFieldError {
  if (isAbortError(cause)) {
    return {
      code: 'internal',
      message: 'The request was stopped before the provider answered.',
      recovery: {
        remediation: 'The run was cancelled. Start it again if you still need the result.',
        retry: 'none',
      },
    };
  }
  return {
    code: 'provider_unavailable',
    message: 'The provider could not be reached.',
    provider,
    recovery: {
      remediation: 'Check the network connection and run the job again.',
      retry: 'idempotent',
    },
  };
}

/** Shorten text so it can sit inside a log line or an error message. */
export function truncate(text: string, max: number): string {
  if (max <= 0) {
    return '';
  }
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, max)}...`;
}

/** True when a rejection came from an abort rather than from the network. */
export function isAbortError(error: unknown): boolean {
  if (error instanceof Error) {
    if (error.name === 'AbortError' || error.name === 'TimeoutError') {
      return true;
    }
  }
  if (typeof error === 'object' && error !== null) {
    const code = (error as { code?: unknown }).code;
    if (code === 'ABORT_ERR') {
      return true;
    }
  }
  return false;
}

/** Render a reply body as text so it can be carried inside an error. */
export function bodyText(body: unknown): string {
  if (typeof body === 'string') {
    return body;
  }
  if (body === undefined || body === null) {
    return '';
  }
  try {
    return JSON.stringify(body);
  } catch {
    return '';
  }
}

/** Pull the provider's own complaint out of a reply body, when there is one. */
export function providerMessage(body: string): string | undefined {
  const trimmed = body.trim();
  if (trimmed.length === 0) {
    return undefined;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return truncate(trimmed, MAX_PROVIDER_MESSAGE);
  }

  if (typeof parsed === 'string') {
    return truncate(parsed, MAX_PROVIDER_MESSAGE);
  }
  if (parsed !== null && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    const candidates = [record.error, record.message, record.detail, record.errors];
    for (const candidate of candidates) {
      const found = firstString(candidate);
      if (found !== undefined) {
        return truncate(found, MAX_PROVIDER_MESSAGE);
      }
    }
  }
  return truncate(trimmed, MAX_PROVIDER_MESSAGE);
}

function firstString(value: unknown): string | undefined {
  if (typeof value === 'string') {
    return value;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = firstString(item);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.message === 'string') {
      return record.message;
    }
    if (typeof record.detail === 'string') {
      return record.detail;
    }
  }
  return undefined;
}

function parseBody(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.length === 0) {
    return '';
  }
  try {
    return JSON.parse(trimmed);
  } catch {
    return text;
  }
}

function parseRetryAfter(headers: Headers): number | undefined {
  const raw = headers.get('retry-after');
  if (raw === null) {
    return undefined;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return undefined;
  }
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.round(seconds);
  }
  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) {
    return undefined;
  }
  return Math.max(0, Math.round((date - Date.now()) / 1000));
}
