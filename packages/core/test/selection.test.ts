import { describe, expect, it } from 'vitest';

import { BUILT_IN_PROVIDERS } from '../src/providers/catalog.js';
import { toGenerationRequest } from '../src/domain/index.js';
import { selectModels } from '../src/application/selection.js';

function selection(hasKey: (providerId: string) => boolean) {
  return { catalog: BUILT_IN_PROVIDERS, hasCredential: hasKey };
}

describe('model selection', () => {
  it('drops a provider whose key is not stored', () => {
    const request = toGenerationRequest({
      operation: 'video.generate',
      prompt: 'a storm over a harbour',
    });

    const outcome = selectModels(request, selection(() => false));

    const falReports = outcome.reports.filter((report) => report.provider === 'fal');
    expect(falReports.length).toBeGreaterThan(0);
    for (const report of falReports) {
      expect(report.eligible).toBe(false);
      expect(report.reasons.join(' ')).toContain('key is stored');
    }
  });

  it('keeps a keyless provider eligible', () => {
    const request = toGenerationRequest({
      operation: 'video.generate',
      prompt: 'a storm over a harbour',
    });

    const outcome = selectModels(request, selection(() => false));
    const mock = outcome.ordered.find((model) => model.provider === 'mock');

    expect(mock).toBeDefined();
    expect(mock?.capabilities.operations).toContain('video.generate');
  });

  it('puts an explicitly requested model first', () => {
    const request = toGenerationRequest({
      operation: 'video.generate',
      prompt: 'a storm over a harbour',
      modelId: 'fal-ai/veo3',
    });

    const outcome = selectModels(request, selection(() => true));
    expect(outcome.ordered[0].id).toBe('fal-ai/veo3');
  });

  it('prefers anime tuned models when the intent is anime', () => {
    const general = toGenerationRequest({
      operation: 'image.generate',
      prompt: 'a girl with a sword',
    });
    const anime = toGenerationRequest({
      operation: 'image.generate',
      prompt: 'a girl with a sword',
      intent: 'anime',
    });

    const generalOutcome = selectModels(general, selection(() => true));
    const animeOutcome = selectModels(anime, selection(() => true));

    const generalTop = generalOutcome.ordered[0];
    const animeTop = animeOutcome.ordered[0];

    expect(animeTop.animeAffinity).toBe('primary');
    expect(generalTop.animeAffinity).not.toBe('primary');
    expect(generalTop.id).not.toBe(animeTop.id);
  });

  it('ranks a keyless local model below every real model', () => {
    const request = toGenerationRequest({
      operation: 'image.generate',
      prompt: 'a girl with a sword',
    });

    const outcome = selectModels(request, selection(() => true));
    const localIndex = outcome.ordered.findIndex((model) => model.local === true);
    const realIndexes = outcome.ordered
      .map((model, index) => (model.local === true ? -1 : index))
      .filter((index) => index >= 0);

    expect(localIndex).toBeGreaterThan(-1);
    expect(realIndexes.length).toBeGreaterThan(0);
    for (const index of realIndexes) {
      expect(index).toBeLessThan(localIndex);
    }
  });

  it('rejects a model whose duration range cannot serve the request', () => {
    const request = toGenerationRequest({
      operation: 'video.generate',
      prompt: 'a storm over a harbour',
      durationSeconds: 42,
    });

    const outcome = selectModels(request, selection(() => true));
    const rejected = outcome.reports.filter(
      (report) => report.eligible === false && report.reasons.join(' ').includes('42s requested'),
    );

    expect(rejected.length).toBeGreaterThan(0);
  });

  it('rejects a model that cannot accept the reference role given', () => {
    const request = toGenerationRequest({
      operation: 'video.image_to_video',
      prompt: 'a storm over a harbour',
      references: [
        { role: 'logo', source: { kind: 'url', url: 'https://example.com/logo.png' } },
      ],
    });

    const outcome = selectModels(request, selection(() => true));
    const rejected = outcome.reports.filter(
      (report) => report.eligible === false && report.reasons.join(' ').includes('role logo'),
    );

    expect(rejected.length).toBeGreaterThan(0);
  });

  it('keeps the fallback chain after the requested model', () => {
    const request = toGenerationRequest({
      operation: 'video.generate',
      prompt: 'a storm over a harbour',
      modelId: 'fal-ai/veo3',
      fallback: ['fal-ai/veo3/fast'],
    });

    const outcome = selectModels(request, selection(() => true));
    expect(outcome.ordered[0].id).toBe('fal-ai/veo3');
    expect(outcome.ordered[1].id).toBe('fal-ai/veo3/fast');
  });
});
