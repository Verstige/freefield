import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, chmod, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

import {
  err,
  ok,
  redactSecret,
  type CredentialRecord,
  type FreeFieldError,
  type Result,
} from '../domain/index.js';

const execFileAsync = promisify(execFile);

export interface SecretStore {
  read(provider: string): Promise<string | undefined>;
  write(provider: string, secret: string): Promise<void>;
  remove(provider: string): Promise<boolean>;
}

interface MetadataFile {
  records: CredentialRecord[];
}

/**
 * macOS Keychain secret store.
 *
 * The secret never touches the filesystem. Only the metadata index lives in
 * the data directory, and that file holds no secret material.
 */
export class KeychainSecretStore implements SecretStore {
  private readonly service: string;

  constructor(service = 'freefield') {
    this.service = service;
  }

  async read(provider: string): Promise<string | undefined> {
    try {
      const { stdout } = await execFileAsync('security', [
        'find-generic-password',
        '-a',
        provider,
        '-s',
        this.service,
        '-w',
      ]);
      const value = stdout.trim();
      return value.length > 0 ? value : undefined;
    } catch {
      return undefined;
    }
  }

  async write(provider: string, secret: string): Promise<void> {
    await execFileAsync('security', [
      'add-generic-password',
      '-U',
      '-a',
      provider,
      '-s',
      this.service,
      '-w',
      secret,
    ]);
  }

  async remove(provider: string): Promise<boolean> {
    try {
      await execFileAsync('security', [
        'delete-generic-password',
        '-a',
        provider,
        '-s',
        this.service,
      ]);
      return true;
    } catch {
      return false;
    }
  }
}

/**
 * Filesystem secret store for hosts without a system keychain.
 *
 * The file is written with owner-only permissions and never leaves the data
 * directory.
 */
export class FileSecretStore implements SecretStore {
  private readonly file: string;
  private readonly secretFile: string;

  constructor(dataDir: string) {
    this.file = join(dataDir, 'credentials.json');
    this.secretFile = join(dataDir, 'secrets.json');
  }

  private async readAll(): Promise<Record<string, string>> {
    try {
      const raw = await readFile(this.secretFile, 'utf8');
      const parsed = JSON.parse(raw) as Record<string, string>;
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  async read(provider: string): Promise<string | undefined> {
    const all = await this.readAll();
    return all[provider];
  }

  async write(provider: string, secret: string): Promise<void> {
    const all = await this.readAll();
    all[provider] = secret;
    await mkdir(dirname(this.secretFile), { recursive: true });
    await writeFile(this.secretFile, JSON.stringify(all, null, 2), { mode: 0o600 });
    await chmod(this.secretFile, 0o600);
  }

  async remove(provider: string): Promise<boolean> {
    const all = await this.readAll();
    if (!(provider in all)) {
      return false;
    }
    delete all[provider];
    await writeFile(this.secretFile, JSON.stringify(all, null, 2), { mode: 0o600 });
    await chmod(this.secretFile, 0o600);
    return true;
  }
}

export async function createSecretStore(dataDir: string): Promise<SecretStore> {
  const forced = process.env.FREEFIELD_KEYSTORE?.toLowerCase();
  if (forced === 'file') {
    return new FileSecretStore(dataDir);
  }
  if (forced === 'keychain') {
    return new KeychainSecretStore();
  }
  if (process.platform === 'darwin') {
    try {
      await access('/usr/bin/security', constants.X_OK);
      return new KeychainSecretStore();
    } catch {
      return new FileSecretStore(dataDir);
    }
  }
  return new FileSecretStore(dataDir);
}

/**
 * Credential vault.
 *
 * Owns the metadata index and delegates secret storage. Callers only ever see
 * redacted records.
 */
export class CredentialVault {
  private readonly metadataFile: string;
  private readonly secrets: SecretStore;

  constructor(dataDir: string, secrets: SecretStore) {
    this.metadataFile = join(dataDir, 'credentials.json');
    this.secrets = secrets;
  }

  private async readMetadata(): Promise<CredentialRecord[]> {
    try {
      const raw = await readFile(this.metadataFile, 'utf8');
      const parsed = JSON.parse(raw) as MetadataFile;
      return Array.isArray(parsed.records) ? parsed.records : [];
    } catch {
      return [];
    }
  }

  private async writeMetadata(records: readonly CredentialRecord[]): Promise<void> {
    await mkdir(dirname(this.metadataFile), { recursive: true });
    await writeFile(this.metadataFile, JSON.stringify({ records }, null, 2), { mode: 0o600 });
    await chmod(this.metadataFile, 0o600);
  }

  async list(): Promise<readonly CredentialRecord[]> {
    return this.readMetadata();
  }

  async get(provider: string): Promise<CredentialRecord | undefined> {
    return (await this.readMetadata()).find((record) => record.provider === provider);
  }

  async set(provider: string, secret: string): Promise<Result<CredentialRecord, FreeFieldError>> {
    const trimmed = secret.trim();
    if (trimmed.length === 0) {
      return err({
        code: 'invalid_request',
        field: 'secret',
        message: 'The key is empty.',
        recovery: {
          remediation: 'Paste the provider key again. A key is a long string from the provider dashboard.',
          retry: 'changed_request',
        },
      });
    }

    try {
      await this.secrets.write(provider, trimmed);
    } catch (cause) {
      return err({
        code: 'internal',
        message: `The key could not be stored: ${cause instanceof Error ? cause.message : String(cause)}`,
        recovery: {
          remediation:
            'Check that the data directory is writable and that the system keychain is unlocked, then set the key again.',
          retry: 'changed_request',
        },
      });
    }

    const records = await this.readMetadata();
    const existing = records.find((record) => record.provider === provider);
    const record: CredentialRecord = {
      provider,
      keyHint: redactSecret(trimmed),
      addedAt: existing?.addedAt ?? new Date().toISOString(),
      status: 'unverified',
    };
    await this.writeMetadata([
      ...records.filter((item) => item.provider !== provider),
      record,
    ]);
    return ok(record);
  }

  async remove(provider: string): Promise<Result<boolean, FreeFieldError>> {
    const removed = await this.secrets.remove(provider);
    const records = await this.readMetadata();
    const remaining = records.filter((record) => record.provider !== provider);
    if (remaining.length !== records.length) {
      await this.writeMetadata(remaining);
    }
    return ok(removed || remaining.length !== records.length);
  }

  async secret(provider: string): Promise<string | undefined> {
    return this.secrets.read(provider);
  }

  async markStatus(
    provider: string,
    status: CredentialRecord['status'],
    message?: string,
  ): Promise<CredentialRecord | undefined> {
    const records = await this.readMetadata();
    const index = records.findIndex((record) => record.provider === provider);
    if (index === -1) {
      return undefined;
    }
    const updated: CredentialRecord = {
      ...records[index],
      status,
      lastValidatedAt: new Date().toISOString(),
      ...(message !== undefined ? { message } : {}),
    };
    const next = [...records];
    next[index] = updated;
    await this.writeMetadata(next);
    return updated;
  }

  async destroy(): Promise<void> {
    await rm(this.metadataFile, { force: true });
  }
}
