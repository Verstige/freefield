import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { createFreeField, type FreeFieldApi } from '../src/index.js';

describe('FreeField studio with the local provider', () => {
  let dataDir: string;
  let studio: FreeFieldApi;

  beforeEach(async () => {
    dataDir = await mkdtemp(join(tmpdir(), 'freefield-test-'));
    studio = await createFreeField({
      dataDir,
      pollIntervalMs: 10,
      maxPollAttempts: 50,
    });
  });

  afterEach(async () => {
    await rm(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 60 });
  });

  it('lists the catalogue with capability detail', async () => {
    const models = studio.listModels();
    expect(models.length).toBeGreaterThan(20);

    const videoModels = studio.listModels({ modality: 'video' });
    expect(videoModels.length).toBeGreaterThan(5);
    for (const model of videoModels) {
      expect(model.modality).toBe('video');
    }
  });

  it('keeps anime-tuned models separate from the general catalogue', async () => {
    const animeModels = studio.listModels({ animeOnly: true });
    expect(animeModels.length).toBeGreaterThan(0);
    for (const model of animeModels) {
      expect(model.animeAffinity).toBe('primary');
    }
  });

  it('generates an image with no provider key and records its provenance', async () => {
    const submitted = await studio.generate({
      operation: 'image.generate',
      prompt: 'a lone lighthouse at dawn',
      label: 'lighthouse',
    });

    expect(submitted.ok).toBe(true);
    if (!submitted.ok) {
      return;
    }

    const finished = await studio.waitForJob(submitted.value.id, 30_000);
    expect(finished.ok).toBe(true);
    if (!finished.ok) {
      return;
    }

    expect(finished.value.state).toBe('succeeded');
    expect(finished.value.artifacts.length).toBe(1);

    const artifact = await studio.getArtifact(finished.value.artifacts[0].id);
    expect(artifact.ok).toBe(true);
    if (!artifact.ok) {
      return;
    }

    expect(artifact.value.provenance.provider).toBe('mock');
    expect(artifact.value.provenance.prompt).toBe('a lone lighthouse at dawn');
    expect(artifact.value.provenance.operation).toBe('image.generate');
    expect(artifact.value.provenance.evidence.length).toBeGreaterThan(0);
    expect(artifact.value.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(artifact.value.bytes).toBeGreaterThan(0);
  });

  it('refuses an empty prompt with recovery guidance', async () => {
    const submitted = await studio.generate({ operation: 'image.generate', prompt: '   ' });
    expect(submitted.ok).toBe(false);
    if (submitted.ok) {
      return;
    }
    expect(submitted.error.code).toBe('invalid_request');
    if (submitted.error.code === 'invalid_request') {
      expect(submitted.error.field).toBe('prompt');
    }
    expect(submitted.error.recovery.remediation.length).toBeGreaterThan(10);
  });

  it('refuses an explicitly named model whose key is not stored', async () => {
    const submitted = await studio.generate({
      operation: 'video.generate',
      prompt: 'a chase through neon rain',
      modelId: 'fal-ai/veo3',
    });
    expect(submitted.ok).toBe(false);
    if (submitted.ok) {
      return;
    }
    expect(submitted.error.code).toBe('missing_credential');
    expect(submitted.error.recovery.remediation).toContain('key');
    expect(submitted.error.recovery.retry).toBe('changed_request');
  });

  it('refuses an explicitly named model that is not in the catalogue', async () => {
    const submitted = await studio.generate({
      operation: 'image.generate',
      prompt: 'a lighthouse at dawn',
      modelId: 'not-a-real/model',
    });
    expect(submitted.ok).toBe(false);
    if (submitted.ok) {
      return;
    }
    expect(submitted.error.code).toBe('unsupported_capability');
    expect(submitted.error.recovery.remediation).toContain('catalogue');
  });

  it('renders a two shot project and assembles it into one clip', async () => {
    const project = await studio.createProject({
      title: 'Test reel',
      shots: [
        { prompt: 'a robot wakes in a dusty lab', durationSeconds: 5 },
        { prompt: 'the robot steps into the rain', durationSeconds: 5 },
      ],
      aspectRatio: '16:9',
    });

    expect(project.ok).toBe(true);
    if (!project.ok) {
      return;
    }

    const rendered = await studio.renderProject(project.value.id);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) {
      return;
    }

    expect(rendered.value.shots.length).toBe(2);
    for (const shot of rendered.value.shots) {
      expect(shot.state).toBe('rendered');
      expect(shot.clipArtifactId).toBeDefined();
      expect(shot.keyframeArtifactId).toBeDefined();
    }

    const assembled = await studio.assembleProject(project.value.id);
    expect(assembled.ok).toBe(true);
    if (!assembled.ok) {
      return;
    }
    expect(assembled.value.kind).toBe('video');
    expect(assembled.value.bytes).toBeGreaterThan(0);
  }, 120_000);

  it('builds a character sheet across five views', async () => {
    const character = await studio.createCharacter({
      name: 'Kite',
      kind: 'anime',
      description: 'a young courier with a red scarf and a chipped delivery pack',
      styleId: 'studio-truetoon',
    });

    expect(character.ok).toBe(true);
    if (!character.ok) {
      return;
    }

    const sheet = await studio.buildCharacterSheet(character.value.id, 'studio-truetoon');
    expect(sheet.ok).toBe(true);
    if (!sheet.ok) {
      return;
    }

    expect(sheet.value.views.length).toBe(5);
    expect(sheet.value.views.map((view) => view.angle)).toEqual([
      'front',
      'three_quarter',
      'profile',
      'back',
      'expression',
    ]);
  }, 120_000);

  it('stores a credential as a redacted record and never as a raw secret', async () => {
    const stored = await studio.setCredential('fal', 'fal-key-1234567890');
    expect(stored.ok).toBe(true);
    if (!stored.ok) {
      return;
    }

    expect(stored.value.keyHint).toBe('****7890');
    expect(JSON.stringify(stored.value)).not.toContain('1234567890');

    const records = await studio.listCredentials();
    expect(records.length).toBe(1);
    expect(records[0].provider).toBe('fal');

    const removed = await studio.removeCredential('fal');
    expect(removed.ok).toBe(true);
    expect((await studio.listCredentials()).length).toBe(0);
  });

  it('renders an ad campaign into one artifact per variant', async () => {
    const campaign = await studio.createAdCampaign({
      name: 'Sneaker launch',
      productDescription: 'a matte black running shoe with a single orange stripe',
      references: [],
      variants: [
        { hook: 'the shoe that survived the marathon', angle: 'lifestyle' },
        { hook: 'three seconds to get dressed', angle: 'problem solution' },
      ],
      operation: 'image.generate',
      aspectRatio: '9:16',
    });

    expect(campaign.ok).toBe(true);
    if (!campaign.ok) {
      return;
    }
    expect(campaign.value.variants.length).toBe(2);

    const rendered = await studio.renderAdCampaign(campaign.value.id);
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) {
      return;
    }

    for (const variant of rendered.value.variants) {
      expect(variant.state).toBe('rendered');
      expect(variant.artifactId).toBeDefined();
      expect(variant.jobIds.length).toBeGreaterThan(0);

      const artifact = await studio.getArtifact(variant.artifactId as string);
      expect(artifact.ok).toBe(true);
    }
  }, 60_000);

  it('refuses an ad campaign with no variants', async () => {
    const campaign = await studio.createAdCampaign({
      name: 'Empty',
      productDescription: 'a product',
      references: [],
      variants: [],
    });

    expect(campaign.ok).toBe(false);
    if (campaign.ok) {
      return;
    }
    expect(campaign.error.code).toBe('invalid_request');
    if (campaign.error.code === 'invalid_request') {
      expect(campaign.error.field).toBe('variants');
    }
  });

  it('reports stats that match the jobs it ran', async () => {
    const submitted = await studio.generate({ operation: 'image.generate', prompt: 'stats probe' });
    if (submitted.ok) {
      await studio.waitForJob(submitted.value.id, 30_000);
    }

    const stats = await studio.stats();
    expect(stats.jobs).toBe(1);
    expect(stats.succeeded).toBe(1);
    expect(stats.byProvider.mock).toBe(1);
  });
});
