'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { Artifact } from '@freefield/core';

import { ApiError, api, artifactFileUrl } from '@/lib/api';
import { Icon } from './Icon';
import { Button, Chip, EmptyState, ErrorNotice, Panel, Toggle } from './primitives';

interface Failure {
  readonly title: string;
  readonly message: string;
  readonly remediation?: string;
  readonly retry?: string;
}

function toFailure(error: unknown): Failure {
  if (error instanceof ApiError) {
    return {
      title: error.code.replace(/_/g, ' '),
      message: error.message,
      remediation: error.recovery.remediation,
      retry: error.recovery.retry,
    };
  }
  return {
    title: 'request failed',
    message: error instanceof Error ? error.message : String(error),
  };
}

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }
  return parsed.toISOString().replace('T', ' ').slice(0, 19);
}

export function LibraryView({
  onUseAsReference,
}: {
  onUseAsReference: (artifact: { artifactId: string; label: string }) => void;
}) {
  const [artifacts, setArtifacts] = useState<readonly Artifact[]>([]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [kind, setKind] = useState<'all' | 'image' | 'video'>('all');

  const refresh = useCallback(async () => {
    try {
      const { artifacts: list } = await api.listArtifacts();
      setArtifacts(list);
    } catch (error) {
      setFailure(toFailure(error));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const filtered = useMemo(
    () => (kind === 'all' ? artifacts : artifacts.filter((artifact) => artifact.kind === kind)),
    [artifacts, kind],
  );

  return (
    <div className="flex flex-col gap-3">
      {failure ? (
        <ErrorNotice
          title={failure.title}
          message={failure.message}
          {...(failure.remediation ? { remediation: failure.remediation } : {})}
          {...(failure.retry ? { retry: failure.retry } : {})}
          onRetry={() => void refresh()}
        />
      ) : null}

      <Panel
        title="Library"
        subtitle={`${artifacts.length} artifacts, newest first`}
        actions={
          <>
            <Toggle
              size="sm"
              value={kind}
              onChange={(value) => setKind(value as typeof kind)}
              options={[
                { value: 'all', label: 'All' },
                { value: 'image', label: 'Images' },
                { value: 'video', label: 'Video' },
              ]}
            />
            <Button icon="refresh" onClick={() => void refresh()}>
              Refresh
            </Button>
          </>
        }
      >
        {filtered.length === 0 ? (
          <EmptyState
            title={artifacts.length === 0 ? 'Nothing produced yet' : 'Nothing of that kind yet'}
            body={
              artifacts.length === 0
                ? 'Every image and clip this studio generates is written to the local store and listed here with its provenance.'
                : 'Switch the filter back to all to see everything the studio has produced.'
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 2xl:grid-cols-3">
            {filtered.map((artifact) => (
              <article key={artifact.id} className="flex flex-col border border-line bg-canvas">
                <a
                  href={artifactFileUrl(artifact.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="block border-b border-line bg-black"
                  title="Open the full-size file"
                >
                  {artifact.kind === 'video' ? (
                    <video
                      src={artifactFileUrl(artifact.id)}
                      className="aspect-video w-full"
                      muted
                      preload="metadata"
                    />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={artifactFileUrl(artifact.id)}
                      alt={artifact.label ?? artifact.id}
                      className="aspect-video w-full object-contain"
                    />
                  )}
                </a>
                <div className="flex flex-1 flex-col gap-2 p-2.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm text-ink">
                      {artifact.label ?? artifact.id}
                    </span>
                    <Chip tone="muted">{artifact.kind}</Chip>
                  </div>
                  <p className="line-clamp-2 text-[11px] leading-relaxed text-ink-3">
                    {artifact.provenance.prompt}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    <Chip tone="neutral" title="Provider that produced it">
                      {artifact.provenance.provider}
                    </Chip>
                    <Chip tone="muted" title="Model that produced it">
                      {artifact.provenance.model}
                    </Chip>
                    {artifact.provenance.seed !== undefined ? (
                      <Chip tone="muted">seed {artifact.provenance.seed}</Chip>
                    ) : null}
                  </div>
                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-line-soft pt-2">
                    <span className="font-mono text-[10px] text-ink-3">
                      {formatDate(artifact.createdAt)}
                    </span>
                    <Button
                      icon="plus"
                      onClick={() =>
                        onUseAsReference({
                          artifactId: artifact.id,
                          label: artifact.label ?? artifact.id,
                        })
                      }
                    >
                      Use as reference
                    </Button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
