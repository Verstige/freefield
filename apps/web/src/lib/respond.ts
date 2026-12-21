import { NextResponse } from 'next/server';
import type { FreeFieldError } from '@freefield/core';

/**
 * One place decides what a domain failure means over HTTP.
 *
 * The `web` layer owns transport concerns only: the core never learns what a
 * status code is, and the route handlers never invent their own mapping.
 */
const STATUS_BY_CODE: Record<FreeFieldError['code'], number> = {
  invalid_request: 400,
  missing_credential: 422,
  credential_rejected: 422,
  provider_unavailable: 503,
  provider_rate_limited: 422,
  provider_rejected: 422,
  provider_timeout: 422,
  unsupported_capability: 409,
  artifact_missing: 404,
  job_not_found: 404,
  limit_exceeded: 422,
  internal: 500,
};

export function statusForError(error: FreeFieldError): number {
  return STATUS_BY_CODE[error.code] ?? 500;
}

/**
 * The recovery travels with the error so the interface can show the operator
 * the next action instead of a dead end.
 */
export function errorResponse(error: FreeFieldError): NextResponse {
  const { recovery, ...rest } = error;
  return NextResponse.json(
    {
      error: {
        ...rest,
        code: error.code,
        message: error.message,
        recovery: {
          remediation: recovery.remediation,
          retry: recovery.retry,
        },
      },
    },
    { status: statusForError(error) },
  );
}

export function invalidRequest(
  message: string,
  remediation: string,
  field?: string,
): NextResponse {
  return errorResponse({
    code: 'invalid_request',
    message,
    recovery: { remediation, retry: 'changed_request' },
    ...(field !== undefined ? { field } : {}),
  });
}

export type JsonBody =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly response: NextResponse };

export async function readJson(request: Request): Promise<JsonBody> {
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return {
      ok: false,
      response: invalidRequest(
        'The request body is not valid JSON.',
        'Send a JSON object with the fields this route expects.',
        'body',
      ),
    };
  }
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return undefined;
  }
  return value as Record<string, unknown>;
}

export function requireString(
  body: Record<string, unknown>,
  field: string,
): { readonly ok: true; readonly value: string } | { readonly ok: false; readonly response: NextResponse } {
  const raw = body[field];
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return {
      ok: false,
      response: invalidRequest(
        `The field "${field}" is missing or empty.`,
        `Send a non-empty string for "${field}" and try the request again.`,
        field,
      ),
    };
  }
  return { ok: true, value: raw };
}
