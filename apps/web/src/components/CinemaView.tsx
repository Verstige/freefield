'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Artifact, CinemaProject, ModelDescriptor } from '@freefield/core';

import { ApiError, api, artifactFileUrl } from '@/lib/api';
import { Icon } from './Icon';
import { Button, Chip, EmptyState, ErrorNotice, Field, Panel } from './primitives';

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

interface ShotDraft {
  readonly key: string;
  prompt: string;
  movement: string;
  lens: string;
  framing: string;
  durationSeconds: number;
}

let draftCounter = 0;

function newShot(): ShotDraft {
  draftCounter += 1;
  return {
    key: `shot_${draftCounter}`,
    prompt: '',
    movement: 'static',
    lens: '35mm',
    framing: 'medium',
    durationSeconds: 5,
  };
}

const STATE_TONE: Record<string, 'neutral' | 'accent' | 'good' | 'bad'> = {
  planned: 'neutral',
  keyframing: 'accent',
  animating: 'accent',
  rendered: 'good',
  failed: 'bad',
};

export function CinemaView({ models }: { models: readonly ModelDescriptor[] }) {
  const [projects, setProjects] = useState<readonly CinemaProject[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [resolution, setResolution] = useState('1080p');
  const [modelId, setModelId] = useState('');
  const [shots, setShots] = useState<ShotDraft[]>([newShot()]);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [assembled, setAssembled] = useState<Artifact | null>(null);

  const refresh = useCallback(async () => {
    try {
      const { projects: list } = await api.listProjects();
      setProjects(list);
      setActiveId((current) => current ?? list[0]?.id ?? null);
    } catch (error) {
      setFailure(toFailure(error));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = projects.find((project) => project.id === activeId) ?? null;

  const createProject = useCallback(async () => {
    const filled = shots.filter((shot) => shot.prompt.trim().length > 0);
    if (filled.length === 0) {
      setFailure({
        title: 'invalid request',
        message: 'A project needs at least one shot with a prompt.',
        remediation: 'Write a prompt for a shot, then create the project again.',
        retry: 'changed_request',
      });
      return;
    }
    setBusy('create');
    setFailure(null);
    try {
      const { project } = await api.createProject({
        title: title.trim() || 'Untitled project',
        shots: filled.map((shot) => ({
          prompt: shot.prompt.trim(),
          camera: {
            movement: shot.movement as never,
            lens: shot.lens as never,
            framing: shot.framing as never,
          },
          durationSeconds: shot.durationSeconds,
        })),
        aspectRatio: aspectRatio as never,
        resolution: resolution as never,
        ...(modelId ? { modelId } : {}),
      });
      setProjects((current) => [project, ...current.filter((entry) => entry.id !== project.id)]);
      setActiveId(project.id);
      setShots([newShot()]);
      setTitle('');
    } catch (error) {
      setFailure(toFailure(error));
    } finally {
      setBusy(null);
    }
  }, [shots, title, aspectRatio, resolution, modelId]);

  const renderProject = useCallback(async () => {
    if (!active) {
      return;
    }
    setBusy('render');
    setFailure(null);
    try {
      const { project } = await api.renderProject(active.id);
      setProjects((current) => current.map((entry) => (entry.id === project.id ? project : entry)));
    } catch (error) {
      setFailure(toFailure(error));
    } finally {
      setBusy(null);
    }
  }, [active]);

  const assembleProject = useCallback(async () => {
    if (!active) {
      return;
    }
    setBusy('assemble');
    setFailure(null);
    try {
      const { artifact } = await api.assembleProject(active.id);
      setAssembled(artifact);
    } catch (error) {
      setFailure(toFailure(error));
    } finally {
      setBusy(null);
    }
  }, [active]);

  return (
    <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-3">
        <Panel
          title="Shot list"
          subtitle={active ? `${active.title} · ${active.shots.length} shots` : 'no project selected'}
          actions={
            active ? (
              <>
                <Button
                  variant="primary"
                  icon="play"
                  disabled={busy !== null}
                  onClick={() => void renderProject()}
                >
                  {busy === 'render' ? 'Rendering…' : 'Render'}
                </Button>
                <Button
                  icon="scissors"
                  disabled={busy !== null}
                  onClick={() => void assembleProject()}
                >
                  {busy === 'assemble' ? 'Stitching…' : 'Assemble'}
                </Button>
              </>
            ) : null
          }
        >
          {failure ? (
            <div className="mb-3">
              <ErrorNotice
                title={failure.title}
                message={failure.message}
                {...(failure.remediation ? { remediation: failure.remediation } : {})}
                {...(failure.retry ? { retry: failure.retry } : {})}
              />
            </div>
          ) : null}

          {!active ? (
            <EmptyState
              title="No project yet"
              body="Describe a sequence on the right, then create the project. Rendering produces a keyframe and a clip for every shot."
            />
          ) : (
            <ol className="flex flex-col gap-2">
              {active.shots.map((shot, index) => (
                <li
                  key={shot.id}
                  className="grid grid-cols-[28px_minmax(0,1fr)_auto] items-start gap-3 border border-line bg-canvas p-2.5"
                >
                  <span className="tnum pt-0.5 text-center font-mono text-xs text-ink-3">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm leading-relaxed text-ink">{shot.prompt}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Chip tone={STATE_TONE[shot.state] ?? 'neutral'}>{shot.state}</Chip>
                      <Chip tone="muted">{shot.durationSeconds}s</Chip>
                      {shot.camera.movement ? (
                        <Chip tone="muted">{shot.camera.movement.replace(/_/g, ' ')}</Chip>
                      ) : null}
                      {shot.camera.lens ? <Chip tone="muted">{shot.camera.lens}</Chip> : null}
                      {shot.camera.framing ? (
                        <Chip tone="muted">{shot.camera.framing.replace(/_/g, ' ')}</Chip>
                      ) : null}
                    </div>
                    {shot.notes ? (
                      <p className="mt-1 text-[11px] leading-relaxed text-ink-3">{shot.notes}</p>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-2">
                    {shot.keyframeArtifactId ? (
                      <a
                        href={artifactFileUrl(shot.keyframeArtifactId)}
                        target="_blank"
                        rel="noreferrer"
                        title="Open the keyframe"
                        className="block h-14 w-14 overflow-hidden border border-line bg-black"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={artifactFileUrl(shot.keyframeArtifactId)}
                          alt={`Keyframe for shot ${index + 1}`}
                          className="h-full w-full object-cover"
                        />
                      </a>
                    ) : (
                      <span
                        className="flex h-14 w-14 items-center justify-center border border-dashed border-line text-ink-3"
                        title="No keyframe yet"
                      >
                        <Icon name="image" className="h-4 w-4" />
                      </span>
                    )}
                    {shot.clipArtifactId ? (
                      <a
                        href={artifactFileUrl(shot.clipArtifactId)}
                        target="_blank"
                        rel="noreferrer"
                        title="Open the clip"
                        className="flex h-14 w-14 items-center justify-center border border-line bg-black text-ink-2 transition-colors duration-150 hover:border-accent"
                      >
                        <Icon name="video" className="h-4 w-4" />
                      </a>
                    ) : (
                      <span
                        className="flex h-14 w-14 items-center justify-center border border-dashed border-line text-ink-3"
                        title="No clip yet"
                      >
                        <Icon name="video" className="h-4 w-4" />
                      </span>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}

          {assembled ? (
            <div className="mt-3 border-t border-line pt-3">
              <p className="label-xs mb-1.5">Assembled clip</p>
              <video
                src={artifactFileUrl(assembled.id)}
                controls
                className="w-full bg-black"
                aria-label={`Assembled clip ${assembled.label ?? assembled.id}`}
              />
            </div>
          ) : null}
        </Panel>

        <Panel title="Projects">
          {projects.length === 0 ? (
            <p className="text-xs text-ink-3">No projects in the local store yet.</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {projects.map((project) => (
                <li key={project.id}>
                  <button
                    type="button"
                    onClick={() => setActiveId(project.id)}
                    className={`flex w-full items-baseline justify-between gap-2 border px-2.5 py-1.5 text-left transition-colors duration-150 ${
                      project.id === activeId
                        ? 'border-accent/60 bg-accent/8'
                        : 'border-line bg-canvas hover:border-ink-3 hover:bg-raise'
                    }`}
                  >
                    <span className="truncate text-sm text-ink">{project.title}</span>
                    <span className="shrink-0 font-mono text-[10px] text-ink-3">
                      {project.shots.length} shots
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-3">
        <Panel
          title="New project"
          actions={
            <Button
              variant="primary"
              icon="plus"
              disabled={busy !== null}
              onClick={() => void createProject()}
            >
              {busy === 'create' ? 'Creating…' : 'Create'}
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            <Field label="Title">
              <input
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Night ferry crossing"
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Aspect ratio">
                <select
                  value={aspectRatio}
                  onChange={(event) => setAspectRatio(event.target.value)}
                >
                  {['16:9', '9:16', '21:9', '4:3', '1:1', '2:3'].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Resolution">
                <select value={resolution} onChange={(event) => setResolution(event.target.value)}>
                  {['720p', '1080p', '4k'].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Model" hint="Leave on automatic to let the studio choose per shot.">
              <select value={modelId} onChange={(event) => setModelId(event.target.value)}>
                <option value="">automatic</option>
                {models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.label} — {model.id}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Panel>

        <Panel
          title="Shots"
          subtitle={`${shots.filter((shot) => shot.prompt.trim().length > 0).length} written`}
          actions={
            <Button icon="plus" onClick={() => setShots((current) => [...current, newShot()])}>
              Add shot
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            {shots.map((shot, index) => (
              <div key={shot.key} className="border border-line bg-canvas p-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="tnum font-mono text-[10px] uppercase tracking-wider text-ink-3">
                    shot {String(index + 1).padStart(2, '0')}
                  </span>
                  {shots.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setShots((current) => current.filter((entry) => entry.key !== shot.key))
                      }
                      className="text-ink-3 transition-colors duration-150 hover:text-bad"
                      aria-label={`Remove shot ${index + 1}`}
                    >
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
                <textarea
                  value={shot.prompt}
                  onChange={(event) =>
                    setShots((current) =>
                      current.map((entry) =>
                        entry.key === shot.key ? { ...entry, prompt: event.target.value } : entry,
                      ),
                    )
                  }
                  rows={3}
                  placeholder="the ferry hull cuts black water, deck lights smeared by spray"
                  className="font-mono text-xs leading-relaxed"
                />
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <select
                    value={shot.movement}
                    onChange={(event) =>
                      setShots((current) =>
                        current.map((entry) =>
                          entry.key === shot.key ? { ...entry, movement: event.target.value } : entry,
                        ),
                      )
                    }
                    aria-label={`Movement for shot ${index + 1}`}
                  >
                    {['static', 'pan_left', 'pan_right', 'tilt_up', 'dolly_in', 'tracking', 'handheld'].map(
                      (value) => (
                        <option key={value} value={value}>
                          {value.replace(/_/g, ' ')}
                        </option>
                      ),
                    )}
                  </select>
                  <select
                    value={shot.lens}
                    onChange={(event) =>
                      setShots((current) =>
                        current.map((entry) =>
                          entry.key === shot.key ? { ...entry, lens: event.target.value } : entry,
                        ),
                      )
                    }
                    aria-label={`Lens for shot ${index + 1}`}
                  >
                    {['24mm', '35mm', '50mm', '85mm', 'anamorphic'].map((value) => (
                      <option key={value} value={value}>
                        {value}
                      </option>
                    ))}
                  </select>
                  <select
                    value={shot.framing}
                    onChange={(event) =>
                      setShots((current) =>
                        current.map((entry) =>
                          entry.key === shot.key ? { ...entry, framing: event.target.value } : entry,
                        ),
                      )
                    }
                    aria-label={`Framing for shot ${index + 1}`}
                  >
                    {['wide', 'medium', 'close_up', 'low_angle', 'over_shoulder'].map((value) => (
                      <option key={value} value={value}>
                        {value.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                  <select
                    value={shot.durationSeconds}
                    onChange={(event) =>
                      setShots((current) =>
                        current.map((entry) =>
                          entry.key === shot.key
                            ? { ...entry, durationSeconds: Number(event.target.value) }
                            : entry,
                        ),
                      )
                    }
                    aria-label={`Duration for shot ${index + 1}`}
                  >
                    {[5, 10].map((value) => (
                      <option key={value} value={value}>
                        {value}s
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}
