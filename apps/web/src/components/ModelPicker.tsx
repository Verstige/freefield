import type { CredentialRecord, ModelDescriptor, ProviderDescriptor } from '@freefield/core';

import { Icon } from './Icon';
import { Chip } from './primitives';

function capabilityChips(model: ModelDescriptor): { label: string; title: string }[] {
  const chips: { label: string; title: string }[] = [];
  const caps = model.capabilities;

  if (caps.durations.length > 0) {
    chips.push({
      label: `${caps.durations.join('/')}s`,
      title: `Clip durations this model accepts: ${caps.durations.join(' seconds, ')} seconds`,
    });
  }
  if (caps.aspectRatios.length > 0) {
    chips.push({
      label: `${caps.aspectRatios.length} ratios`,
      title: `Frame ratios: ${caps.aspectRatios.join(', ')}`,
    });
  }
  if (caps.references.max > 0) {
    chips.push({
      label: `${caps.references.max} refs`,
      title: `Accepts up to ${caps.references.max} reference images, roles: ${caps.references.roles.join(', ')}`,
    });
  }
  if (caps.supportsNegativePrompt) {
    chips.push({ label: 'neg', title: 'Accepts a negative prompt' });
  }
  if (caps.supportsSeed) {
    chips.push({ label: 'seed', title: 'Accepts a fixed seed' });
  }
  if (caps.supportsCameraControl) {
    chips.push({ label: 'camera', title: 'Accepts camera movement, lens and framing' });
  }
  return chips;
}

export function ModelPicker({
  providers,
  models,
  credentials,
  selectedId,
  onSelect,
  animeFirst,
}: {
  providers: readonly ProviderDescriptor[];
  models: readonly ModelDescriptor[];
  credentials: readonly CredentialRecord[];
  selectedId: string | null;
  onSelect: (modelId: string) => void;
  animeFirst: boolean;
}) {
  const keyedProviders = new Set(credentials.map((record) => record.provider));

  const grouped = providers.map((provider) => {
    const providerModels = models.filter((model) => model.provider === provider.id);
    const ordered = animeFirst
      ? [...providerModels].sort((left, right) => {
          const rank = (model: ModelDescriptor) =>
            model.animeAffinity === 'primary' ? 0 : model.animeAffinity === 'secondary' ? 1 : 2;
          const delta = rank(left) - rank(right);
          return delta !== 0 ? delta : left.label.localeCompare(right.label);
        })
      : providerModels;
    return { provider, models: ordered };
  });

  return (
    <div className="flex flex-col gap-3">
      {grouped.map(({ provider, models: providerModels }) => {
        const hasKey = keyedProviders.has(provider.id);
        const needsKey = provider.requiresKey && !hasKey;
        return (
          <div key={provider.id}>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-ink">{provider.label}</span>
                <span className="font-mono text-[10px] text-ink-3">{provider.id}</span>
              </div>
              {provider.requiresKey ? (
                <Chip tone={hasKey ? 'good' : 'bad'}>
                  {hasKey ? 'key stored' : 'no key'}
                </Chip>
              ) : (
                <Chip tone="accent">no key needed</Chip>
              )}
            </div>
            <div className="flex flex-col gap-1">
              {providerModels.map((model) => {
                const selected = model.id === selectedId;
                return (
                  <button
                    key={model.id}
                    type="button"
                    onClick={() => onSelect(model.id)}
                    aria-pressed={selected}
                    className={`group w-full border px-2.5 py-2 text-left transition-colors duration-150 ${
                      selected
                        ? 'border-accent/60 bg-accent/8'
                        : 'border-line bg-canvas hover:border-ink-3 hover:bg-raise'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm text-ink">{model.label}</span>
                      <span className="shrink-0 font-mono text-[10px] text-ink-3">{model.id}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Chip tone="muted">{model.modality}</Chip>
                      {model.animeAffinity === 'primary' ? (
                        <Chip tone="accent" title="Anime-tuned model">
                          anime
                        </Chip>
                      ) : model.animeAffinity === 'secondary' ? (
                        <Chip tone="muted" title="Handles anime work, but is not the first choice">
                          anime ok
                        </Chip>
                      ) : null}
                      {model.local ? (
                        <Chip tone="muted" title="Runs on this machine with no provider key">
                          local
                        </Chip>
                      ) : null}
                      {capabilityChips(model).map((chip) => (
                        <Chip key={chip.label} tone="neutral" title={chip.title}>
                          {chip.label}
                        </Chip>
                      ))}
                      {needsKey ? (
                        <Chip tone="bad" title={`${provider.label} has no key stored, so this model cannot run.`}>
                          needs key
                        </Chip>
                      ) : null}
                    </div>
                    {model.notes ? (
                      <p className="mt-1.5 text-[11px] leading-relaxed text-ink-3">{model.notes}</p>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-3">
        <Icon name="lock" className="mt-px h-3.5 w-3.5 shrink-0" />
        A model whose provider has no key stored cannot run. Add one on the Keys view and it becomes
        available here.
      </p>
    </div>
  );
}
