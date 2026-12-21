export type CredentialStatus = 'unverified' | 'valid' | 'invalid';

/**
 * Public shape of a stored credential.
 *
 * The secret itself never enters the domain. Only a redacted hint travels so
 * an operator can tell two keys apart without the value leaving the vault.
 */
export interface CredentialRecord {
  readonly provider: string;
  readonly keyHint: string;
  readonly addedAt: string;
  readonly lastValidatedAt?: string;
  readonly status: CredentialStatus;
  readonly scopes?: readonly string[];
  readonly message?: string;
}

export interface CredentialInput {
  readonly provider: string;
  readonly secret: string;
}

export function redactSecret(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 4) {
    return '****';
  }
  return `****${trimmed.slice(-4)}`;
}
