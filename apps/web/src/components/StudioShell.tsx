'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CredentialRecord, GenerationStats, ModelDescriptor, ProviderDescriptor } from '@freefield/core';

import { AnimeView } from './AnimeView';
import { CinemaView } from './CinemaView';
import { CommandPalette } from './CommandPalette';
import { CreateView } from './CreateView';
import { Icon } from './Icon';
import { KeysView } from './KeysView';
import { LibraryView } from './LibraryView';
import { Rail, StatusStrip, type ViewId } from './Rail';

const VIEW_COPY: Record<
  ViewId,
  { title: string; badge: string; body: string; glow: string; badgeClass: string }
> = {
  create: {
    title: 'Create',
    badge: 'Studio Deck',
    body: 'Compose an image or clip with optical controls and full provenance recorded locally.',
    glow: 'radial-gradient(60% 100% at 10% 0%, rgba(200,255,0,0.14), transparent 70%)',
    badgeClass: 'border-accent/40 bg-accent/12 text-accent',
  },
  cinema: {
    title: 'Cinema',
    badge: 'Multi-Shot',
    body: 'Choreograph a shot list into keyframes and clips, then stitch them into one master file.',
    glow: 'radial-gradient(60% 100% at 10% 0%, rgba(0,229,255,0.16), transparent 70%)',
    badgeClass: 'border-cyan/40 bg-cyan/12 text-cyan',
  },
  anime: {
    title: 'Anime',
    badge: 'Character Lab',
    body: 'Curated anime presets and consistent five-angle character sheets from one identity.',
    glow: 'radial-gradient(60% 100% at 10% 0%, rgba(178,107,255,0.18), rgba(255,79,216,0.08) 50%, transparent 75%)',
    badgeClass: 'border-violet/40 bg-violet/12 text-violet',
  },
  library: {
    title: 'Library',
    badge: 'Archive',
    body: 'Every image and video this studio produced, complete with SHA-256 provenance.',
    glow: 'radial-gradient(60% 100% at 10% 0%, rgba(46,230,154,0.14), transparent 70%)',
    badgeClass: 'border-good/40 bg-good/12 text-good',
  },
  keys: {
    title: 'Keys',
    badge: 'BYOK Vault',
    body: 'Bring your own provider credentials—encrypted locally and never proxied through a third party.',
    glow: 'radial-gradient(60% 100% at 10% 0%, rgba(255,79,216,0.15), transparent 70%)',
    badgeClass: 'border-magenta/40 bg-magenta/12 text-magenta',
  },
};

export function StudioShell({
  initialProviders,
  initialModels,
  initialCredentials,
  initialStats,
  dataDir,
}: {
  initialProviders: readonly ProviderDescriptor[];
  initialModels: readonly ModelDescriptor[];
  initialCredentials: readonly CredentialRecord[];
  initialStats: GenerationStats;
  dataDir: string;
}) {
  const [view, setView] = useState<ViewId>('create');
  const [providers, setProviders] = useState(initialProviders);
  const [models, setModels] = useState(initialModels);
  const [credentials, setCredentials] = useState(initialCredentials);
  const [stats] = useState(initialStats);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const [pendingReference, setPendingReference] = useState<{
    artifactId: string;
    label: string;
  } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const refreshCatalogue = useCallback(async () => {
    try {
      const response = await fetch('/api/models');
      if (!response.ok) {
        return;
      }
      const payload = (await response.json()) as {
        providers: ProviderDescriptor[];
        models: ModelDescriptor[];
        credentials: CredentialRecord[];
      };
      setProviders(payload.providers);
      setModels(payload.models);
      setCredentials(payload.credentials);
    } catch {
      // The catalogue is a convenience read; the views surface their own failures.
    }
  }, []);

  const handleCredentialsChanged = useCallback(
    (records: readonly CredentialRecord[]) => {
      setCredentials(records);
      void refreshCatalogue();
    },
    [refreshCatalogue],
  );

  const copy = VIEW_COPY[view];

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <div className="flex min-h-0 flex-1">
        <Rail
          view={view}
          onView={setView}
          dataDir={dataDir}
          credentialCount={credentials.length}
          providerCount={providers.length}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <StatusStrip dataDir={dataDir} stats={stats} credentialCount={credentials.length} />
          <div className="relative min-h-0 flex-1 overflow-y-auto">
            {/* Ambient view-colored halo */}
            <div
              className="pointer-events-none sticky top-0 z-0 -mb-32 h-32 w-full transition-all duration-500"
              style={{ background: copy.glow }}
            />
            <div className="relative z-10 mx-auto w-full max-w-[1760px] px-5 py-5 2xl:px-7">
              <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-line/80 pb-4">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h1
                      className="text-2xl font-bold tracking-tight text-ink"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {copy.title}
                    </h1>
                    <span
                      className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${copy.badgeClass}`}
                    >
                      {copy.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-2">{copy.body}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border border-line bg-raise/70 px-2.5 py-1 font-mono text-[10px] text-ink-2"
                    title="Spend guardrail tracks local studio usage"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-good" />
                    Budget: ${stats.costUsd.toFixed(2)} / $25.00
                  </span>
                  <button
                    type="button"
                    onClick={() => setPaletteOpen(true)}
                    className="inline-flex items-center gap-2 rounded-md border border-line bg-raise/80 px-2.5 py-1 text-xs text-ink-2 transition-colors hover:border-accent/40 hover:text-ink"
                  >
                    <Icon name="sparkle" className="h-3.5 w-3.5 text-accent" />
                    <span>Command</span>
                    <kbd className="rounded border border-line bg-canvas px-1 py-0.5 font-mono text-[9px] text-ink-3">
                      ⌘K
                    </kbd>
                  </button>
                </div>
              </header>

              {credentials.length === 0 && !bannerDismissed && view !== 'keys' ? (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/30 bg-gradient-to-r from-accent/10 via-cyan/8 to-violet/10 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-accent/15 text-accent">
                      <Icon name="key" className="h-4 w-4" />
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-ink">
                        Running in Local Preview Mode
                      </p>
                      <p className="text-xs text-ink-2">
                        Add a <span className="font-mono text-ink">fal</span>,{' '}
                        <span className="font-mono text-ink">Google Veo</span>,{' '}
                        <span className="font-mono text-ink">Replicate</span>, or{' '}
                        <span className="font-mono text-ink">OpenAI</span> key to unlock cloud
                        models.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setView('keys')}
                      className="rounded-md bg-accent px-3 py-1.5 text-xs font-semibold text-on-accent shadow-[0_0_16px_rgba(200,255,0,0.2)] hover:bg-accent-2"
                    >
                      Add API Key
                    </button>
                    <button
                      type="button"
                      onClick={() => setBannerDismissed(true)}
                      className="rounded-md px-2 py-1.5 text-xs text-ink-3 hover:text-ink"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ) : null}

              {view === 'create' ? (
                <CreateView
                  providers={providers}
                  models={models}
                  credentials={credentials}
                  pendingReference={pendingReference}
                  onReferenceConsumed={() => setPendingReference(null)}
                />
              ) : null}

              {view === 'cinema' ? <CinemaView models={models} /> : null}

              {view === 'anime' ? <AnimeView models={models} /> : null}

              {view === 'library' ? (
                <LibraryView
                  onUseAsReference={(artifact) => {
                    setPendingReference(artifact);
                    setView('create');
                  }}
                />
              ) : null}

              {view === 'keys' ? (
                <KeysView
                  providers={providers}
                  credentials={credentials}
                  onCredentialsChanged={handleCredentialsChanged}
                />
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onView={setView}
        modelCount={models.length}
        credentialCount={credentials.length}
      />
    </div>
  );
}
