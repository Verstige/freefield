import type { CredentialRecord, GenerationStats, ModelDescriptor, ProviderDescriptor } from '@freefield/core';

import { Icon, type IconName } from './Icon';

export type ViewId = 'create' | 'cinema' | 'anime' | 'library' | 'keys';

const VIEWS: { id: ViewId; label: string; icon: IconName; hint: string }[] = [
  { id: 'create', label: 'Create', icon: 'aperture', hint: 'Compose a single image or clip' },
  { id: 'cinema', label: 'Cinema', icon: 'film', hint: 'Shot list rendered into one clip' },
  { id: 'anime', label: 'Anime', icon: 'sparkle', hint: 'Style presets and character sheets' },
  { id: 'library', label: 'Library', icon: 'grid', hint: 'Everything this studio produced' },
  { id: 'keys', label: 'Keys', icon: 'key', hint: 'Provider keys stored on this machine' },
];

export function Rail({
  view,
  onView,
  dataDir,
  credentialCount,
  providerCount,
}: {
  view: ViewId;
  onView: (view: ViewId) => void;
  dataDir: string;
  credentialCount: number;
  providerCount: number;
}) {
  return (
    <nav className="flex w-[188px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="border-b border-line px-3 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 items-center justify-center bg-accent font-mono text-[11px] font-bold text-on-accent">
            F
          </span>
          <div className="leading-tight">
            <p className="text-sm font-medium tracking-tight text-ink">FreeField</p>
            <p className="text-[10px] uppercase tracking-[0.09em] text-ink-3">Studio</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-0.5 p-2">
        {VIEWS.map((entry) => {
          const active = entry.id === view;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => onView(entry.id)}
              title={entry.hint}
              aria-current={active ? 'page' : undefined}
              className={`flex items-center gap-2.5 rounded-sm px-2 py-1.5 text-left transition-colors duration-150 ${
                active ? 'bg-raise-2 text-ink' : 'text-ink-2 hover:bg-raise hover:text-ink'
              }`}
            >
              <Icon
                name={entry.icon}
                className={`h-4 w-4 shrink-0 ${active ? 'text-accent' : 'text-ink-3'}`}
              />
              <span className="text-sm">{entry.label}</span>
              {active ? <span className="ml-auto h-3.5 w-0.5 bg-accent" /> : null}
            </button>
          );
        })}
      </div>

      <div className="mt-auto border-t border-line p-3">
        <p className="label-xs">Local store</p>
        <p
          className="mt-1 break-all font-mono text-[10px] leading-relaxed text-ink-2"
          title={dataDir}
        >
          {dataDir}
        </p>
        <p className="mt-2 font-mono text-[10px] text-ink-3">
          {credentialCount} of {providerCount} provider keys stored
        </p>
        <p className="mt-1 text-[10px] leading-relaxed text-ink-3">
          Keys stay on this machine and are never sent anywhere except to the provider that issued
          them.
        </p>
      </div>
    </nav>
  );
}

export function StatusStrip({
  dataDir,
  stats,
  credentialCount,
}: {
  dataDir: string;
  stats: GenerationStats;
  credentialCount: number;
}) {
  return (
    <div className="flex shrink-0 items-center gap-4 border-b border-line bg-panel px-3 py-1.5 font-mono text-[10px] text-ink-3">
      <span className="flex items-center gap-1.5" title="Everything this studio writes lands here">
        <Icon name="layers" className="h-3 w-3" />
        {dataDir}
      </span>
      <span className="flex items-center gap-1.5" title="Provider keys stored in the local vault">
        <Icon name="key" className="h-3 w-3" />
        {credentialCount} key{credentialCount === 1 ? '' : 's'} stored
      </span>
      <span title="Jobs recorded in the local store">
        {stats.jobs} jobs / {stats.succeeded} ok / {stats.failed} failed
      </span>
      <span title="Total spend recorded across every job">
        ${stats.costUsd.toFixed(4)}
      </span>
      <span className="ml-auto hidden items-center gap-1.5 text-ink-3 lg:flex">
        <Icon name="lock" className="h-3 w-3" />
        byok &mdash; nothing leaves this machine but your prompts and your own keys
      </span>
    </div>
  );
}
