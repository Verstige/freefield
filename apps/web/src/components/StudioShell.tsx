'use client';

import { useCallback, useState } from 'react';
import type { CredentialRecord, GenerationStats, ModelDescriptor, ProviderDescriptor } from '@freefield/core';

import { AnimeView } from './AnimeView';
import { CinemaView } from './CinemaView';
import { CreateView } from './CreateView';
import { KeysView } from './KeysView';
import { LibraryView } from './LibraryView';
import { Rail, StatusStrip, type ViewId } from './Rail';

const VIEW_COPY: Record<ViewId, { title: string; body: string }> = {
  create: {
    title: 'Create',
    body: 'One image or one clip, with the full request recorded alongside it.',
  },
  cinema: {
    title: 'Cinema',
    body: 'A shot list rendered into keyframes and clips, then stitched into one file.',
  },
  anime: {
    title: 'Anime',
    body: 'Style presets and five-angle character sheets built from one identity.',
  },
  library: {
    title: 'Library',
    body: 'Every file this studio has produced, with its provenance.',
  },
  keys: {
    title: 'Keys',
    body: 'Provider credentials held in the local vault on this machine.',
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
  const [stats, setStats] = useState(initialStats);
  const [pendingReference, setPendingReference] = useState<{
    artifactId: string;
    label: string;
  } | null>(null);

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
          <div className="min-h-0 flex-1 overflow-y-auto bg-canvas">
            <div className="mx-auto w-full max-w-[1760px] px-4 py-4 2xl:px-6">
              <header className="mb-4 flex flex-wrap items-end justify-between gap-3 border-b border-line pb-3">
                <div>
                  <h1 className="text-xl font-medium tracking-tight text-ink">{copy.title}</h1>
                  <p className="mt-0.5 text-xs text-ink-3">{copy.body}</p>
                </div>
              </header>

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
    </div>
  );
}
