import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFreeField, type FreeFieldApi } from '../src/index.js';

const SENTINEL = 'SENTINEL-SECRET-abcdef123456';

describe('secret containment', () => {
  let dataDir: string;
  let studio: FreeFieldApi;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'freefield-secret-'));
    studio = await createFreeField({
      dataDir,
      pollIntervalMs: 10,
      maxPollAttempts: 5,
    });
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 60 });
  });

  it('never lets a stored key reach a public payload', async () => {
    await studio.setCredential('fal', SENTINEL);

    const credentials = await studio.listCredentials();
    const validation = await studio.validateCredential('fal');
    const refused = await studio.generate({
      operation: 'video.generate',
      prompt: 'a storm over a harbour',
      modelId: 'fal-ai/veo3',
    });
    const jobs = await studio.listJobs();
    const artifacts = await studio.listArtifacts();

    const payload = JSON.stringify({
      credentials,
      validation: validation.ok ? validation.value : validation.error,
      refused: refused.ok ? refused.value : refused.error,
      jobs,
      artifacts,
      stats: await studio.stats(),
    });

    expect(payload).not.toContain(SENTINEL);
    expect(credentials[0]?.keyHint).toBe('****3456');
    expect(JSON.stringify(credentials)).not.toContain('abcdef');
  });

  it('keeps the secret out of the on-disk metadata index', async () => {
    await studio.setCredential('fal', SENTINEL);

    const raw = await readFile(join(dataDir, 'credentials.json'), 'utf8');
    expect(raw).not.toContain(SENTINEL);
    expect(raw).toContain('****3456');
  });

  it('refuses the keyless provider path without echoing the key', async () => {
    await studio.setCredential('replicate', SENTINEL);

    const refused = await studio.generate({
      operation: 'video.generate',
      prompt: 'a storm over a harbour',
      modelId: 'fal-ai/veo3',
    });

    expect(refused.ok).toBe(false);
    if (refused.ok) {
      return;
    }
    expect(refused.error.code).toBe('missing_credential');
    expect(JSON.stringify(refused.error)).not.toContain(SENTINEL);
  });
});
