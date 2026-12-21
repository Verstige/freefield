import type { GenerationStats } from '@freefield/core';

import { Icon, type IconName } from './Icon';
import { FreeFieldLogo } from './Logo';

export type ViewId = 'create' | 'cinema' | 'anime' | 'library' | 'keys';

const VIEWS: {
  id: ViewId;
  label: string;
  icon: IconName;
  hint: string;
  accentClass: string;
  activeBg: string;
  barClass: string;
  dotColor: string;
}[] = [
  {
    id: 'create',
    label: 'Create',
    icon: 'aperture',
    hint: 'Compose a single image or clip',
    accentClass: 'text-accent',
    activeBg: 'bg-accent/12 border-accent/35 shadow-[0_0_20px_rgba(200,255,0,0.08)]',
    barClass: 'bg-accent shadow-[0_0_10px_#c8ff00]',
    dotColor: '#c8ff00',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    icon: 'film',
    hint: 'Shot list rendered into one clip',
    accentClass: 'text-cyan',
    activeBg: 'bg-cyan/12 border-cyan/35 shadow-[0_0_20px_rgba(0,229,255,0.08)]',
    barClass: 'bg-cyan shadow-[0_0_10px_#00e5ff]',
    dotColor: '#00e5ff',
  },
  {
    id: 'anime',
    label: 'Anime',
    icon: 'sparkle',
    hint: 'Style presets and character sheets',
    accentClass: 'text-violet',
    activeBg: 'bg-violet/12 border-violet/35 shadow-[0_0_20px_rgba(178,107,255,0.1)]',
    barClass: 'bg-gradient-to-b from-violet to-magenta shadow-[0_0_10px_#b26bff]',
    dotColor: '#b26bff',
  },
  {
    id: 'library',
    label: 'Library',
    icon: 'grid',
    hint: 'Everything this studio produced',
    accentClass: 'text-good',
    activeBg: 'bg-good/12 border-good/35 shadow-[0_0_20px_rgba(46,230,154,0.08)]',
    barClass: 'bg-good shadow-[0_0_10px_#2ee69a]',
    dotColor: '#2ee69a',
  },
  {
    id: 'keys',
    label: 'Keys',
    icon: 'key',
    hint: 'Provider keys stored on this machine',
    accentClass: 'text-magenta',
    activeBg: 'bg-magenta/12 border-magenta/35 shadow-[0_0_20px_rgba(255,79,216,0.08)]',
    barClass: 'bg-magenta shadow-[0_0_10px_#ff4fd8]',
    dotColor: '#ff4fd8',
  },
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
    <nav className="relative flex w-[212px] shrink-0 flex-col border-r border-line/80 bg-[#090b11]/95 backdrop-blur-xl">
      {/* Subtle top-left brand glow */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 opacity-30"
        style={{
          background:
            'radial-gradient(80% 100% at 30% 0%, rgba(200,255,0,0.22), rgba(0,229,255,0.08) 55%, transparent 100%)',
        }}
      />

      <div className="relative border-b border-line/80 px-3.5 py-4">
        <div className="flex items-center gap-3">
          <FreeFieldLogo size={34} />
          <div className="leading-tight">
            <p
              className="text-[15px] font-bold tracking-tight text-ink"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              FreeField
            </p>
            <p className="gradient-text text-[10px] font-semibold uppercase tracking-[0.14em]">
              BYOK Studio
            </p>
          </div>
        </div>
      </div>

      <div className="relative flex flex-col gap-1 p-2.5">
        <p className="label-xs px-2 pb-1 pt-0.5 text-ink-3">Workspace</p>
        {VIEWS.map((entry) => {
          const active = entry.id === view;
          return (
            <button
              key={entry.id}
              type="button"
              onClick={() => onView(entry.id)}
              title={entry.hint}
              aria-current={active ? 'page' : undefined}
              className={`group relative flex items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-all duration-150 ${
                active
                  ? `${entry.activeBg} text-ink`
                  : 'border-transparent text-ink-2 hover:border-line/70 hover:bg-raise/70 hover:text-ink'
              }`}
            >
              {active ? (
                <span
                  className={`absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full ${entry.barClass}`}
                />
              ) : null}
              <Icon
                name={entry.icon}
                className={`h-4 w-4 shrink-0 transition-colors ${
                  active ? entry.accentClass : 'text-ink-3 group-hover:text-ink-2'
                }`}
              />
              <span className={`text-sm ${active ? 'font-semibold' : 'font-medium'}`}>
                {entry.label}
              </span>
              {active ? (
                <span
                  className="pulse-dot ml-auto h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: entry.dotColor }}
                />
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="mt-auto border-t border-line/80 bg-canvas/40 p-3.5">
        <div className="flex items-center justify-between">
          <p className="label-xs">Local vault</p>
          <span className="inline-flex items-center gap-1 rounded-full border border-good/30 bg-good/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-good">
            <span className="h-1 w-1 rounded-full bg-good" />
            live
          </span>
        </div>
        <p
          className="mt-1.5 truncate rounded-sm border border-line/70 bg-canvas/80 px-2 py-1 font-mono text-[10px] text-ink-2"
          title={dataDir}
        >
          {dataDir}
        </p>
        <div className="mt-2.5 flex items-center justify-between font-mono text-[10px]">
          <span className="text-ink-3">Provider keys</span>
          <span className="font-semibold text-ink">
            {credentialCount} / {providerCount}
          </span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-raise">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${providerCount > 0 ? Math.min(100, (credentialCount / providerCount) * 100) : 0}%`,
              background: 'linear-gradient(90deg, #c8ff00, #00e5ff, #b26bff)',
            }}
          />
        </div>
        <p className="mt-2 text-[10px] leading-relaxed text-ink-3">
          Keys stay on this machine and never leave except to their issuing provider.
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
    <div className="flex shrink-0 items-center gap-3 border-b border-line/80 bg-[#090b11]/90 px-4 py-2 font-mono text-[10px] backdrop-blur-md">
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raise/70 px-2 py-0.5 text-ink-2"
        title="Everything this studio writes lands here"
      >
        <Icon name="layers" className="h-3 w-3 text-cyan" />
        <span className="max-w-[200px] truncate">{dataDir}</span>
      </span>
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-accent/25 bg-accent/10 px-2 py-0.5 font-medium text-accent"
        title="Provider keys stored in the local vault"
      >
        <Icon name="key" className="h-3 w-3" />
        {credentialCount} key{credentialCount === 1 ? '' : 's'}
      </span>
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raise/70 px-2 py-0.5 text-ink-2"
        title="Jobs recorded in the local store"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-good" />
        {stats.jobs} jobs &middot; {stats.succeeded} ok
        {stats.failed > 0 ? <span className="text-bad">&middot; {stats.failed} fail</span> : null}
      </span>
      <span
        className="inline-flex items-center gap-1 rounded-full border border-violet/30 bg-violet/10 px-2 py-0.5 font-medium text-violet"
        title="Total spend recorded across every job"
      >
        ${stats.costUsd.toFixed(4)}
      </span>
      <span className="ml-auto hidden items-center gap-1.5 text-ink-3 lg:flex">
        <Icon name="lock" className="h-3 w-3 text-good" />
        byok local-first studio
      </span>
    </div>
  );
}
