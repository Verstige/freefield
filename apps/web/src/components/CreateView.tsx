'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  Artifact,
  CredentialRecord,
  GenerationOperation,
  ModelDescriptor,
  ProviderDescriptor,
} from '@freefield/core';

import { ApiError, api, artifactFileUrl } from '@/lib/api';
import { CameraPresets } from './CameraPresets';
import { Icon } from './Icon';
import { ModelPicker } from './ModelPicker';
import {
  Button,
  Chip,
  EmptyState,
  ErrorNotice,
  Field,
  KeyValue,
  Panel,
  ProgressBar,
  Toggle,
} from './primitives';

interface Reference {
  readonly id: string;
  readonly role: string;
  readonly label: string;
  readonly source: { readonly kind: 'path'; readonly path: string } | { readonly kind: 'artifact'; readonly artifactId: string };
}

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

const ROLE_OPTIONS = ['subject', 'style', 'scene', 'pose', 'character'] as const;

export function CreateView({
  providers,
  models,
  credentials,
  pendingReference,
  onReferenceConsumed,
}: {
  providers: readonly ProviderDescriptor[];
  models: readonly ModelDescriptor[];
  credentials: readonly CredentialRecord[];
  pendingReference: { readonly artifactId: string; readonly label: string } | null;
  onReferenceConsumed: () => void;
}) {
  const [intent, setIntent] = useState<'general' | 'anime'>('general');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [modelId, setModelId] = useState<string>('mock/studio-image');
  const [duration, setDuration] = useState(5);
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [resolution, setResolution] = useState('1024');
  const [seed, setSeed] = useState('');
  const [movement, setMovement] = useState('static');
  const [lens, setLens] = useState('50mm');
  const [framing, setFraming] = useState('medium');
  const [references, setReferences] = useState<Reference[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [jobId, setJobId] = useState<string | null>(null);
  const [jobState, setJobState] = useState<string>('idle');
  const [progress, setProgress] = useState<number | undefined>(undefined);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [result, setResult] = useState<Artifact | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const model = useMemo(
    () => models.find((entry) => entry.id === modelId) ?? models[0],
    [models, modelId],
  );

  const operation: GenerationOperation = model?.modality === 'video' ? 'video.generate' : 'image.generate';

  useEffect(() => {
    if (!model) {
      return;
    }
    const durations = model.capabilities.durations;
    if (durations.length > 0 && !durations.includes(duration)) {
      setDuration(durations[0]);
    }
    const ratios = model.capabilities.aspectRatios;
    if (ratios.length > 0 && !ratios.includes(aspectRatio as never)) {
      setAspectRatio(ratios[0]);
    }
    const resolutions = model.capabilities.resolutions;
    if (resolutions.length > 0 && !resolutions.includes(resolution as never)) {
      setResolution(resolutions[0]);
    }
  }, [model, duration, aspectRatio, resolution]);

  useEffect(() => {
    if (!pendingReference) {
      return;
    }
    setReferences((current) => {
      if (current.some((entry) => entry.source.kind === 'artifact' && entry.source.artifactId === pendingReference.artifactId)) {
        return current;
      }
      return [
        ...current,
        {
          id: `ref_${pendingReference.artifactId}`,
          role: 'subject',
          label: pendingReference.label,
          source: { kind: 'artifact', artifactId: pendingReference.artifactId },
        },
      ];
    });
    onReferenceConsumed();
  }, [pendingReference, onReferenceConsumed]);

  useEffect(() => {
    return () => {
      if (pollRef.current) {
        clearTimeout(pollRef.current);
      }
    };
  }, []);

  const uploadFiles = useCallback(async (files: FileList | null) => {
    if (!files || files.length === 0) {
      return;
    }
    setUploading(true);
    setFailure(null);
    try {
      for (const file of Array.from(files)) {
        const uploaded = await api.uploadReference(file);
        setReferences((current) => [
          ...current,
          {
            id: uploaded.id,
            role: 'style',
            label: uploaded.name,
            source: { kind: 'path', path: uploaded.path },
          },
        ]);
      }
    } catch (error) {
      setFailure(toFailure(error));
    } finally {
      setUploading(false);
    }
  }, []);

  const pollJob = useCallback(
    async (id: string) => {
      try {
        const { job } = await api.getJob(id);
        setJobState(job.state);
        setProgress(job.progress);

        if (job.state === 'succeeded') {
          const artifactId = job.artifacts[0]?.id;
          if (artifactId) {
            const { artifacts } = await api.listArtifacts();
            const found = artifacts.find((artifact) => artifact.id === artifactId);
            setResult(found ?? null);
            requestAnimationFrame(() => {
              resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
          }
          return;
        }
        if (job.state === 'failed' || job.state === 'cancelled') {
          const error = job.error;
          setFailure(
            error
              ? {
                  title: error.code.replace(/_/g, ' '),
                  message: error.message,
                  remediation: error.recovery.remediation,
                  retry: error.recovery.retry,
                }
              : { title: `job ${job.state}`, message: 'The job ended without producing a file.' },
          );
          return;
        }
        pollRef.current = setTimeout(() => void pollJob(id), 700);
      } catch (error) {
        setFailure(toFailure(error));
      }
    },
    [],
  );

  const generate = useCallback(async () => {
    if (!model) {
      return;
    }
    setFailure(null);
    setResult(null);
    setProgress(undefined);
    setJobState('submitting');

    const acceptedRoles = model.capabilities.references.roles;
    const maxRefs = model.capabilities.references.max;
    let dropped = 0;
    const usable: Reference[] = [];
    for (const reference of references) {
      if (maxRefs === 0) {
        dropped += 1;
        continue;
      }
      if (!acceptedRoles.includes(reference.role as never)) {
        dropped += 1;
        continue;
      }
      usable.push(reference);
    }
    const trimmed = usable.slice(0, maxRefs);
    dropped += usable.length - trimmed.length;

    try {
      const { job } = await api.createJob({
        operation,
        prompt: prompt.trim(),
        ...(model.capabilities.supportsNegativePrompt && negativePrompt.trim()
          ? { negativePrompt: negativePrompt.trim() }
          : {}),
        ...(trimmed.length > 0
          ? {
              references: trimmed.map((reference) => ({
                role: reference.role as never,
                source: reference.source,
                label: reference.label,
              })),
            }
          : {}),
        ...(model.capabilities.durations.length > 0 ? { durationSeconds: duration } : {}),
        ...(model.capabilities.aspectRatios.length > 0 ? { aspectRatio: aspectRatio as never } : {}),
        ...(model.capabilities.resolutions.length > 0 ? { resolution: resolution as never } : {}),
        ...(model.capabilities.supportsSeed && seed.trim() ? { seed: Number(seed) } : {}),
        ...(model.capabilities.supportsCameraControl
          ? {
              camera: {
                movement: movement as never,
                lens: lens as never,
                framing: framing as never,
              },
            }
          : {}),
        modelId: model.id,
        intent,
        label: prompt.trim().slice(0, 60) || 'untitled',
      });

      setJobId(job.id);
      setJobState(job.state);
      if (job.state === 'succeeded' || job.state === 'failed' || job.state === 'cancelled') {
        await pollJob(job.id);
      } else {
        pollRef.current = setTimeout(() => void pollJob(job.id), 500);
      }
    } catch (error) {
      setJobState('failed');
      setFailure(toFailure(error));
    }
  }, [
    model,
    operation,
    prompt,
    negativePrompt,
    references,
    duration,
    aspectRatio,
    resolution,
    seed,
    movement,
    lens,
    framing,
    intent,
    pollJob,
  ]);

  const busy = jobState === 'queued' || jobState === 'submitting' || jobState === 'running';
  const durations = model?.capabilities.durations ?? [];
  const ratios = model?.capabilities.aspectRatios ?? [];
  const resolutions = model?.capabilities.resolutions ?? [];

  return (
    <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_380px] 2xl:grid-cols-[minmax(0,1fr)_360px_400px]">
      <div className="flex min-w-0 flex-col gap-3 xl:col-start-1 xl:row-start-1">
        <Panel
          title="Prompt"
          subtitle={`${prompt.length} / 8000 characters`}
          actions={
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const base = prompt.trim() || 'a lone courier standing on a rain-soaked neon rooftop at midnight';
                  const tag =
                    intent === 'anime'
                      ? `${lens} anamorphic anime key visual, crisp cel shading, dramatic rim light, vibrant neon reflections, studio quality, ${movement.replace(/_/g, ' ')}`
                      : `shot on ${lens}, volumetric lighting, high-contrast cinema grade, ultra-detailed texture, ${movement.replace(/_/g, ' ')} camera move`;
                  setPrompt(base.includes(lens) ? base : `${base}, ${tag}`);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-violet/40 bg-violet/12 px-2.5 py-1 font-mono text-[10px] font-semibold text-violet transition-colors hover:bg-violet/20"
                title="Enrich prompt with camera, lighting, and style tags"
              >
                <Icon name="sparkle" className="h-3 w-3" />
                Enhance
              </button>
              <Toggle
                size="sm"
                value={intent}
                onChange={(value) => setIntent(value as 'general' | 'anime')}
                options={[
                  { value: 'general', label: 'General' },
                  { value: 'anime', label: 'Anime' },
                ]}
              />
            </div>
          }
        >
          <textarea
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            rows={7}
            placeholder="a lighthouse at dawn, rotating beam cutting through low sea fog, long lens, cold blue shadows"
            className="font-mono text-sm leading-relaxed"
          />
          {intent === 'anime' ? (
            <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-3">
              <Icon name="sparkle" className="mt-px h-3.5 w-3.5 shrink-0 text-accent" />
              Anime intent pushes anime-tuned models to the top of the picker and scores them first when
              the studio chooses a model on its own.
            </p>
          ) : null}
        </Panel>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Panel title="References" subtitle={`${references.length} attached`}>
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                void uploadFiles(event.dataTransfer.files);
              }}
              className={`flex flex-col items-start gap-1.5 border border-dashed px-3 py-4 transition-colors duration-150 ${
                dragging ? 'border-accent bg-accent/8' : 'border-line bg-canvas'
              }`}
            >
              <div className="flex items-center gap-2 text-xs text-ink-2">
                <Icon name="upload" className="h-4 w-4 text-ink-3" />
                {uploading ? 'Uploading to the local store…' : 'Drop images to attach as references'}
              </div>
              <p className="text-[11px] leading-relaxed text-ink-3">
                The file is copied into the local data directory and passed to the provider by path.
              </p>
              <label className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-sm border border-line bg-raise px-2.5 py-1.5 text-sm text-ink transition-colors duration-150 hover:border-ink-3 hover:bg-raise-2">
                <Icon name="plus" className="h-3.5 w-3.5" />
                Choose files
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => void uploadFiles(event.target.files)}
                />
              </label>
            </div>

            {references.length > 0 ? (
              <ul className="mt-2 flex flex-col gap-1.5">
                {references.map((reference) => (
                  <li
                    key={reference.id}
                    className="flex items-center gap-2 border border-line bg-canvas px-2 py-1.5"
                  >
                    <Icon name="image" className="h-3.5 w-3.5 shrink-0 text-ink-3" />
                    <span className="min-w-0 flex-1 truncate text-xs text-ink-2">{reference.label}</span>
                    <select
                      value={reference.role}
                      onChange={(event) =>
                        setReferences((current) =>
                          current.map((entry) =>
                            entry.id === reference.id ? { ...entry, role: event.target.value } : entry,
                          ),
                        )
                      }
                      className="!w-auto !px-1.5 !py-0.5 !text-[11px]"
                      aria-label={`Reference role for ${reference.label}`}
                    >
                      {ROLE_OPTIONS.map((role) => (
                        <option key={role} value={role}>
                          {role}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() =>
                        setReferences((current) => current.filter((entry) => entry.id !== reference.id))
                      }
                      className="text-ink-3 transition-colors duration-150 hover:text-bad"
                      aria-label={`Remove reference ${reference.label}`}
                    >
                      <Icon name="close" className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </Panel>

          <Panel title="Negative prompt" subtitle={model?.capabilities.supportsNegativePrompt ? undefined : 'not supported by this model'}>
            <textarea
              value={negativePrompt}
              onChange={(event) => setNegativePrompt(event.target.value)}
              rows={4}
              disabled={!model?.capabilities.supportsNegativePrompt}
              placeholder="blurry, low detail, extra fingers, watermark"
              className="font-mono text-sm leading-relaxed disabled:opacity-40"
            />
          </Panel>
        </div>

        <Panel title="Camera" subtitle={model?.capabilities.supportsCameraControl ? undefined : 'not supported by this model'}>
          {model?.capabilities.supportsCameraControl ? (
            <div className="mb-3">
              <CameraPresets value={movement} onChange={setMovement} />
            </div>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Movement">
              <select
                value={movement}
                disabled={!model?.capabilities.supportsCameraControl}
                onChange={(event) => setMovement(event.target.value)}
              >
                {[
                  'static',
                  'pan_left',
                  'pan_right',
                  'tilt_up',
                  'tilt_down',
                  'zoom_in',
                  'zoom_out',
                  'dolly_in',
                  'dolly_out',
                  'orbit_left',
                  'orbit_right',
                  'crane_up',
                  'crane_down',
                  'tracking',
                  'handheld',
                  'aerial',
                ].map((value) => (
                  <option key={value} value={value}>
                    {value.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Lens">
              <select
                value={lens}
                disabled={!model?.capabilities.supportsCameraControl}
                onChange={(event) => setLens(event.target.value)}
              >
                {['14mm', '18mm', '24mm', '35mm', '50mm', '85mm', '135mm', 'anamorphic', 'macro', 'tilt_shift'].map(
                  (value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ),
                )}
              </select>
            </Field>
            <Field label="Framing">
              <select
                value={framing}
                disabled={!model?.capabilities.supportsCameraControl}
                onChange={(event) => setFraming(event.target.value)}
              >
                {[
                  'wide',
                  'medium',
                  'close_up',
                  'extreme_close_up',
                  'over_shoulder',
                  'low_angle',
                  'high_angle',
                  'birds_eye',
                  'dutch_angle',
                  'profile',
                ].map((value) => (
                  <option key={value} value={value}>
                    {value.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </Panel>
      </div>

      <div className="flex min-w-0 flex-col gap-3 xl:col-start-2 xl:row-start-1">
        <Panel title="Model" subtitle={model?.id}>
          <div className="max-h-[420px] overflow-y-auto pr-1">
            <ModelPicker
              providers={providers}
              models={models}
              credentials={credentials}
              selectedId={modelId}
              onSelect={setModelId}
              animeFirst={intent === 'anime'}
            />
          </div>
        </Panel>

        <Panel title="Parameters">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Duration">
              <select
                value={duration}
                disabled={durations.length === 0}
                onChange={(event) => setDuration(Number(event.target.value))}
              >
                {(durations.length > 0 ? durations : [5]).map((value) => (
                  <option key={value} value={value}>
                    {value} seconds
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Aspect ratio">
              <select
                value={aspectRatio}
                disabled={ratios.length === 0}
                onChange={(event) => setAspectRatio(event.target.value)}
              >
                {(ratios.length > 0 ? ratios : ['16:9']).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Resolution">
              <select
                value={resolution}
                disabled={resolutions.length === 0}
                onChange={(event) => setResolution(event.target.value)}
              >
                {(resolutions.length > 0 ? resolutions : ['1024']).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Seed">
              <input
                type="number"
                value={seed}
                disabled={!model?.capabilities.supportsSeed}
                onChange={(event) => setSeed(event.target.value)}
                placeholder="random"
                className="font-mono"
              />
            </Field>
          </div>

          <div className="mt-3 flex items-center gap-2 border-t border-line-soft pt-3">
            <Button
              variant="primary"
              icon="play"
              onClick={() => void generate()}
              disabled={busy || prompt.trim().length === 0}
              className="flex-1"
            >
              {busy ? 'Running…' : 'Generate'}
            </Button>
            {busy && jobId ? (
              <Button
                variant="ghost"
                icon="stop"
                onClick={() => {
                  if (jobId) {
                    void api.cancelJob(jobId).catch(() => undefined);
                  }
                }}
              >
                Cancel
              </Button>
            ) : null}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            {busy
              ? `The job is ${jobState}. The studio polls until it reaches a final state.`
              : 'The job runs on the provider you chose and every file it produces is written to the local store.'}
          </p>
        </Panel>

      </div>

      <div
        ref={resultRef}
        className="scroll-mt-2 xl:col-span-2 xl:row-start-2 2xl:col-span-1 2xl:col-start-3 2xl:row-start-1"
      >
      <Panel
        title="Result"
        subtitle={result ? result.label : undefined}
        className="@container"
      >
        {failure ? (
          <ErrorNotice
            title={failure.title}
            message={failure.message}
            {...(failure.remediation ? { remediation: failure.remediation } : {})}
            {...(failure.retry ? { retry: failure.retry } : {})}
            onRetry={() => void generate()}
          />
        ) : null}

        {busy ? (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between font-mono text-[10px] uppercase tracking-wider text-ink-3">
              <span>{jobState}</span>
              <span>{jobId}</span>
            </div>
            <ProgressBar value={progress} />
          </div>
        ) : null}

        {result ? (
          <div className="grid grid-cols-1 gap-3 @md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] @md:items-start">
            <div className="border border-line bg-canvas p-2">
              {result.kind === 'video' ? (
                <video
                  src={artifactFileUrl(result.id)}
                  controls
                  className="max-h-[440px] w-full bg-black"
                  aria-label={`Generated clip ${result.label ?? result.id}`}
                />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={artifactFileUrl(result.id)}
                  alt={result.label ?? `Generated image ${result.id}`}
                  className="max-h-[440px] w-full bg-black object-contain"
                />
              )}
            </div>
            <div className="flex min-w-0 flex-col gap-3">
            <dl>
              <KeyValue label="provider">{result.provenance.provider}</KeyValue>
              <KeyValue label="model">{result.provenance.model}</KeyValue>
              <KeyValue label="operation">{result.provenance.operation}</KeyValue>
              <KeyValue label="prompt">{result.provenance.prompt}</KeyValue>
              {result.provenance.negativePrompt ? (
                <KeyValue label="negative">{result.provenance.negativePrompt}</KeyValue>
              ) : null}
              {result.provenance.seed !== undefined ? (
                <KeyValue label="seed">{result.provenance.seed}</KeyValue>
              ) : null}
              {result.provenance.durationSeconds !== undefined ? (
                <KeyValue label="duration">{result.provenance.durationSeconds}s</KeyValue>
              ) : null}
              {result.provenance.aspectRatio ? (
                <KeyValue label="aspect">{result.provenance.aspectRatio}</KeyValue>
              ) : null}
              {result.provenance.resolution ? (
                <KeyValue label="resolution">{result.provenance.resolution}</KeyValue>
              ) : null}
              {result.provenance.camera ? (
                <KeyValue label="camera">
                  {Object.entries(result.provenance.camera)
                    .map(([key, value]) => `${key}=${String(value)}`)
                    .join(' ')}
                </KeyValue>
              ) : null}
              {result.width && result.height ? (
                <KeyValue label="size">
                  {result.width}×{result.height}
                </KeyValue>
              ) : null}
              {result.bytes !== undefined ? (
                <KeyValue label="bytes">{result.bytes}</KeyValue>
              ) : null}
            </dl>
            <div>
              <p className="label-xs mb-1.5">Evidence</p>
              <ul className="flex flex-col gap-1">
                {result.provenance.evidence.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-col gap-0.5 border border-line-soft bg-canvas px-2 py-1.5"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs text-ink-2">{entry.summary}</span>
                      <Chip tone="muted">{entry.kind}</Chip>
                    </div>
                    <span className="break-all font-mono text-[10px] text-ink-3">
                      {entry.producedBy}
                      {entry.digest ? ` · ${entry.digest.slice(0, 16)}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
            </div>
          </div>
        ) : !busy && !failure ? (
          <EmptyState
            title="Nothing generated yet"
            body="Write a prompt, pick a model and press Generate. The result, its provenance and the evidence trail land here."
          />
        ) : null}
      </Panel>
      </div>
    </div>
  );
}
