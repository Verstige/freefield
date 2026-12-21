/**
 * Typed error algebra.
 *
 * Every failure carries its own remediation. A refusal that conforms to the
 * input contract never falls back to schema guidance, so the producing layer
 * owns the recovery text rather than a shared projection guessing at it.
 */

export type RetryDisposition =
  | 'idempotent'
  | 'changed_request'
  | 'none';

export interface Recovery {
  /** Plain-words instruction that closes the gap, addressed to the operator. */
  readonly remediation: string;
  /** Whether an unchanged retry is safe, needs a changed request, or must not be retried. */
  readonly retry: RetryDisposition;
  /** Extra context kept for the caller, never for the user interface. */
  readonly detail?: string;
}

export interface ErrorBase {
  readonly message: string;
  readonly recovery: Recovery;
}

export interface InvalidRequestError extends ErrorBase {
  readonly code: 'invalid_request';
  readonly field?: string;
}

export interface MissingCredentialError extends ErrorBase {
  readonly code: 'missing_credential';
  readonly provider: string;
  readonly keyUrl: string;
}

export interface CredentialRejectedError extends ErrorBase {
  readonly code: 'credential_rejected';
  readonly provider: string;
  readonly status?: number;
}

export interface ProviderUnavailableError extends ErrorBase {
  readonly code: 'provider_unavailable';
  readonly provider: string;
  readonly status?: number;
}

export interface ProviderRateLimitedError extends ErrorBase {
  readonly code: 'provider_rate_limited';
  readonly provider: string;
  readonly retryAfterSeconds?: number;
}

export interface ProviderRejectedError extends ErrorBase {
  readonly code: 'provider_rejected';
  readonly provider: string;
  readonly status?: number;
  readonly providerMessage?: string;
}

export interface ProviderTimeoutError extends ErrorBase {
  readonly code: 'provider_timeout';
  readonly provider: string;
  readonly elapsedMs: number;
}

export interface UnsupportedCapabilityError extends ErrorBase {
  readonly code: 'unsupported_capability';
  readonly model: string;
  readonly capability: string;
  readonly alternatives: readonly string[];
}

export interface ArtifactMissingError extends ErrorBase {
  readonly code: 'artifact_missing';
  readonly artifactId: string;
  readonly locator?: string;
}

export interface JobNotFoundError extends ErrorBase {
  readonly code: 'job_not_found';
  readonly jobId: string;
}

export interface LimitExceededError extends ErrorBase {
  readonly code: 'limit_exceeded';
  readonly limit: string;
  readonly observed: number;
  readonly ceiling: number;
}

export interface InternalError extends ErrorBase {
  readonly code: 'internal';
  readonly cause?: string;
}

export type FreeFieldError =
  | InvalidRequestError
  | MissingCredentialError
  | CredentialRejectedError
  | ProviderUnavailableError
  | ProviderRateLimitedError
  | ProviderRejectedError
  | ProviderTimeoutError
  | UnsupportedCapabilityError
  | ArtifactMissingError
  | JobNotFoundError
  | LimitExceededError
  | InternalError;

export type ErrorCode = FreeFieldError['code'];

export function isErrorCode(error: FreeFieldError, code: ErrorCode): boolean {
  return error.code === code;
}

export function errorSummary(error: FreeFieldError): string {
  switch (error.code) {
    case 'invalid_request':
      return error.field ? `${error.field}: ${error.message}` : error.message;
    case 'missing_credential':
      return `${error.provider} key missing: ${error.message}`;
    case 'credential_rejected':
      return `${error.provider} rejected the key: ${error.message}`;
    case 'provider_unavailable':
      return `${error.provider} unavailable: ${error.message}`;
    case 'provider_rate_limited':
      return `${error.provider} rate limited: ${error.message}`;
    case 'provider_rejected':
      return `${error.provider} rejected the request: ${error.message}`;
    case 'provider_timeout':
      return `${error.provider} timed out: ${error.message}`;
    case 'unsupported_capability':
      return `${error.model} cannot ${error.capability}: ${error.message}`;
    case 'artifact_missing':
      return `Artifact ${error.artifactId} missing: ${error.message}`;
    case 'job_not_found':
      return `Job ${error.jobId} not found: ${error.message}`;
    case 'limit_exceeded':
      return `${error.limit} limit exceeded: ${error.message}`;
    case 'internal':
      return error.message;
  }
}
