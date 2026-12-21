import { readFile } from 'node:fs/promises';

import {
  createId,
  err,
  ok,
  type Artifact,
  type EvidenceRef,
  type FreeFieldError,
  type GenerationRequest,
  type Job,
  type JobAttempt,
  type ModelDescriptor,
  type ProviderDescriptor,
  type Result,
} from '../domain/index.js';
import type {
  GenerationProvider,
  ProviderArtifact,
  ProviderContext,
  ProviderSubmission,
} from '../providers/provider.js';
import { resolveReferences } from './references.js';
import { explicitModelError, noModelError, selectModels, type SelectionContext } from './selection.js';
import { sha256, type ArtifactStore, type JsonFileCollection } from './store.js';

export interface RunnerDeps {
  readonly catalog: readonly ProviderDescriptor[];
  readonly providers: ReadonlyMap<string, GenerationProvider>;
  readonly hasCredential: (providerId: string) => boolean;
  readonly secretFor: (providerId: string) => Promise<string | undefined>;
  readonly artifacts: ArtifactStore;
  readonly jobs: JsonFileCollection<Job>;
  readonly pollIntervalMs: number;
  readonly maxPollAttempts: number;
  readonly downloadTimeoutMs: number;
  readonly fetchImpl?: typeof fetch;
}

export interface SubmitOutcome {
  readonly job: Job;
  readonly provider: GenerationProvider;
  readonly model: ModelDescriptor;
}

function evidence(
  kind: EvidenceRef['kind'],
  summary: string,
  producedBy: string,
  digest?: string,
  locator?: string,
): EvidenceRef {
  return {
    id: createId('ev'),
    kind,
    summary,
    producedBy,
    createdAt: new Date().toISOString(),
    ...(digest !== undefined ? { digest } : {}),
    ...(locator !== undefined ? { locator } : {}),
  };
}

async function materialize(
  artifact: ProviderArtifact,
  jobId: string,
  request: GenerationRequest,
  model: ModelDescriptor,
  provider: string,
  deps: RunnerDeps,
  requestEvidence: readonly EvidenceRef[],
): Promise<Result<Artifact, FreeFieldError>> {
  const id = createId('art');
  const createdAt = new Date().toISOString();

  let bytes: Uint8Array;
  let locator: string;

  if (artifact.uri.startsWith('data:')) {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(artifact.uri);
    if (!match) {
      return err({
        code: 'provider_rejected',
        provider,
        status: 200,
        message: 'The provider returned a payload that is not a readable data URI.',
        recovery: {
          remediation: 'Run the job again. If it keeps failing, the provider changed its response shape.',
          retry: 'changed_request',
        },
      });
    }
    bytes = new Uint8Array(Buffer.from(match[2], 'base64'));
    locator = `data:${match[1]}`;
  } else if (artifact.uri.startsWith('http://') || artifact.uri.startsWith('https://')) {
    const fetchImpl = deps.fetchImpl ?? globalThis.fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), deps.downloadTimeoutMs);
    try {
      const response = await fetchImpl(artifact.uri, { signal: controller.signal });
      if (!response.ok) {
        return err({
          code: 'provider_unavailable',
          provider,
          status: response.status,
          message: `The generated file could not be downloaded (HTTP ${response.status}).`,
          recovery: {
            remediation:
              'The generation succeeded but the file host refused the download. Run the job again, or download the file manually from the provider dashboard.',
            retry: 'idempotent',
          },
        });
      }
      bytes = new Uint8Array(Buffer.from(await response.arrayBuffer()));
      locator = artifact.uri;
    } catch (cause) {
      return err({
        code: 'provider_timeout',
        provider,
        elapsedMs: deps.downloadTimeoutMs,
        message: `The generated file could not be downloaded: ${
          cause instanceof Error ? cause.message : String(cause)
        }`,
        recovery: {
          remediation:
            'Check the network connection to the file host and run the job again. The provider job already ran, so a retry may bill again.',
          retry: 'changed_request',
        },
      });
    } finally {
      clearTimeout(timer);
    }
  } else {
    try {
      bytes = new Uint8Array(await readFile(artifact.uri));
      locator = artifact.uri;
    } catch (cause) {
      return err({
        code: 'artifact_missing',
        artifactId: id,
        locator: artifact.uri,
        message: `The generated file could not be read: ${
          cause instanceof Error ? cause.message : String(cause)
        }`,
        recovery: {
          remediation: 'Run the job again, or check that the temporary file was not removed.',
          retry: 'changed_request',
        },
      });
    }
  }

  const provenance = {
    provider,
    model: model.id,
    operation: request.operation,
    prompt: request.prompt,
    ...(request.negativePrompt !== undefined ? { negativePrompt: request.negativePrompt } : {}),
    ...(request.seed !== undefined ? { seed: request.seed } : {}),
    ...(request.durationSeconds !== undefined
      ? { durationSeconds: request.durationSeconds }
      : {}),
    ...(request.aspectRatio !== undefined ? { aspectRatio: request.aspectRatio } : {}),
    ...(request.resolution !== undefined ? { resolution: request.resolution } : {}),
    ...(request.style !== undefined ? { style: request.style } : {}),
    ...(request.camera !== undefined
      ? { camera: request.camera as unknown as Record<string, unknown> }
      : {}),
    parameters: request.extra ?? {},
    evidence: [
      ...requestEvidence,
      evidence('artifact', `${artifact.kind} produced by ${model.label}`, provider, sha256(bytes), locator),
    ],
    createdAt,
  };

  const record: Artifact = {
    id,
    kind: artifact.kind,
    uri: '',
    mimeType: artifact.mimeType,
    ...(artifact.width !== undefined ? { width: artifact.width } : {}),
    ...(artifact.height !== undefined ? { height: artifact.height } : {}),
    ...(artifact.durationSeconds !== undefined
      ? { durationSeconds: artifact.durationSeconds }
      : {}),
    provenance,
    createdAt,
    label: request.label ?? model.label,
  };

  const stored = await deps.artifacts.write(record, bytes);
  return ok(stored.artifact);
}

/**
 * Runs one generation from submission to stored artifact.
 *
 * The runner owns the attempt chain. A failure on one model can fall through
 * to the next candidate, and every attempt keeps its own failure context so a
 * later success never hides why an earlier model was dropped.
 */
export class GenerationRunner {
  constructor(private readonly deps: RunnerDeps) {}

  async submit(request: GenerationRequest): Promise<Result<SubmitOutcome, FreeFieldError>> {
    const context: SelectionContext = {
      catalog: this.deps.catalog,
      hasCredential: this.deps.hasCredential,
    };
    const outcome = selectModels(request, context);
    if (request.model?.mode === 'explicit') {
      const refusal = explicitModelError(request, outcome, this.deps.catalog);
      if (refusal) {
        return err(refusal);
      }
    }
    if (outcome.ordered.length === 0) {
      return err(noModelError(request, outcome));
    }

    const model = outcome.ordered[0];
    const provider = this.deps.providers.get(model.provider);
    if (!provider) {
      return err({
        code: 'internal',
        message: `No adapter is registered for the ${model.provider} provider.`,
        recovery: {
          remediation: 'This is a build problem in FreeField. Report it with the model id.',
          retry: 'none',
        },
      });
    }

    const secret = provider.descriptor.requiresKey
      ? await this.deps.secretFor(model.provider)
      : 'local';
    if (provider.descriptor.requiresKey && !secret) {
      return err({
        code: 'missing_credential',
        provider: model.provider,
        keyUrl: provider.descriptor.keyUrl,
        message: `No ${model.provider} key is stored, so ${model.label} cannot run.`,
        recovery: {
          remediation: `Create a key at ${provider.descriptor.keyUrl} and store it with \`freefield keys set ${model.provider}\`.`,
          retry: 'changed_request',
        },
      });
    }

    const now = new Date().toISOString();
    const job: Job = {
      id: createId('job'),
      state: 'queued',
      operation: request.operation,
      request,
      provider: model.provider,
      model: model.id,
      attempts: [],
      artifacts: [],
      createdAt: now,
      updatedAt: now,
      ...(request.label !== undefined ? { label: request.label } : {}),
      ...(request.projectId !== undefined ? { projectId: request.projectId } : {}),
    };

    await this.deps.jobs.put(job.id, job);
    return ok({ job, provider, model });
  }

  async run(
    job: Job,
    candidates: readonly ModelDescriptor[],
    controller: AbortController,
  ): Promise<Job> {
    let current = job;
    const attempts: JobAttempt[] = [];
    let lastError: FreeFieldError | undefined;

    for (const model of candidates) {
      const provider = this.deps.providers.get(model.provider);
      if (!provider) {
        continue;
      }
      const secret = provider.descriptor.requiresKey
        ? await this.deps.secretFor(model.provider)
        : 'local';
      if (provider.descriptor.requiresKey && !secret) {
        lastError = {
          code: 'missing_credential',
          provider: model.provider,
          keyUrl: provider.descriptor.keyUrl,
          message: `No ${model.provider} key is stored.`,
          recovery: {
            remediation: `Store a ${model.provider} key with \`freefield keys set ${model.provider}\`.`,
            retry: 'changed_request',
          },
        };
        continue;
      }

      const attempt: JobAttempt = {
        attempt: attempts.length + 1,
        provider: model.provider,
        model: model.id,
        startedAt: new Date().toISOString(),
        outcome: 'pending',
      };

      current = {
        ...current,
        state: 'submitting',
        provider: model.provider,
        model: model.id,
        updatedAt: new Date().toISOString(),
        attempts: [...attempts, attempt],
      };
      await this.deps.jobs.put(current.id, current);

      const result = await this.runAttempt(current, provider, model, secret ?? 'local', controller);

      if (result.ok) {
        const finished: JobAttempt = {
          ...attempt,
          finishedAt: new Date().toISOString(),
          outcome: 'succeeded',
          ...(result.value.providerJobId !== undefined
            ? { providerJobId: result.value.providerJobId }
            : {}),
        };
        const artifacts = result.value.artifacts.map((artifact) => ({
          id: artifact.id,
          kind: artifact.kind,
          uri: artifact.uri,
        }));
        const done: Job = {
          ...current,
          state: 'succeeded',
          artifacts,
          attempts: [...attempts, finished],
          progress: 1,
          updatedAt: new Date().toISOString(),
        };
        await this.deps.jobs.put(done.id, done);
        return done;
      }

      const failed: JobAttempt = {
        ...attempt,
        finishedAt: new Date().toISOString(),
        outcome: 'failed',
        error: result.error,
      };
      attempts.push(failed);
      lastError = result.error;
      current = {
        ...current,
        state: 'failed',
        error: result.error,
        attempts: [...attempts],
        updatedAt: new Date().toISOString(),
      };
      await this.deps.jobs.put(current.id, current);

      if (result.error.recovery.retry === 'none') {
        break;
      }
    }

    const finalError: FreeFieldError = lastError ?? {
      code: 'internal',
      message: 'No provider attempt was made.',
      recovery: {
        remediation: 'Pick a model explicitly and run the job again.',
        retry: 'changed_request',
      },
    };

    const failedJob: Job = {
      ...current,
      state: 'failed',
      error: finalError,
      attempts,
      updatedAt: new Date().toISOString(),
    };
    await this.deps.jobs.put(failedJob.id, failedJob);
    return failedJob;
  }

  private async runAttempt(
    job: Job,
    provider: GenerationProvider,
    model: ModelDescriptor,
    secret: string,
    controller: AbortController,
  ): Promise<
    Result<{ artifacts: Artifact[]; providerJobId?: string }, FreeFieldError>
  > {
    const request = job.request;
    const resolved = await resolveReferences(request.references, this.deps.artifacts);
    if (!resolved.ok) {
      return resolved;
    }

    const requestEvidence = evidence(
      'request',
      `${request.operation} on ${model.label}`,
      'freefield/core',
      sha256(Buffer.from(request.prompt)),
    );

    const context: ProviderContext = {
      secret,
      references: resolved.value,
      signal: controller.signal,
      onProgress: (progress) => {
        void this.updateProgress(job.id, progress);
      },
      fetchImpl: this.deps.fetchImpl,
    };

    const submitted = await provider.submit(request, model, context);
    if (!submitted.ok) {
      return submitted;
    }

    const submission: ProviderSubmission = submitted.value;
    let providerJobId = submission.providerJobId;

    if (submission.state !== 'complete') {
      const completion = await this.pollToCompletion(provider, submission, model, context);
      if (!completion.ok) {
        return completion;
      }
      providerJobId = completion.value.providerJobId ?? providerJobId;
      const artifacts: Artifact[] = [];
      for (const artifact of completion.value.artifacts) {
        const stored = await materialize(
          artifact,
          job.id,
          request,
          model,
          provider.descriptor.id,
          this.deps,
          [requestEvidence],
        );
        if (!stored.ok) {
          return stored;
        }
        artifacts.push(stored.value);
      }
      return ok({
        artifacts,
        ...(providerJobId !== undefined ? { providerJobId } : {}),
      });
    }

    const artifacts: Artifact[] = [];
    for (const artifact of submission.artifacts ?? []) {
      const stored = await materialize(
        artifact,
        job.id,
        request,
        model,
        provider.descriptor.id,
        this.deps,
        [requestEvidence],
      );
      if (!stored.ok) {
        return stored;
      }
      artifacts.push(stored.value);
    }
    return ok({
      artifacts,
      ...(providerJobId !== undefined ? { providerJobId } : {}),
    });
  }

  private async pollToCompletion(
    provider: GenerationProvider,
    submission: ProviderSubmission,
    model: ModelDescriptor,
    context: ProviderContext,
  ): Promise<
    Result<
      { artifacts: readonly ProviderArtifact[]; providerJobId?: string },
      FreeFieldError
    >
  > {
    for (let attempt = 0; attempt < this.deps.maxPollAttempts; attempt += 1) {
      if (context.signal?.aborted) {
        return err({
          code: 'internal',
          message: 'The job was cancelled.',
          recovery: {
            remediation: 'Start the job again when you want it to finish.',
            retry: 'changed_request',
          },
        });
      }

      await new Promise((resolve) => setTimeout(resolve, this.deps.pollIntervalMs));

      const progressed = await provider.poll(submission, model, context);
      if (!progressed.ok) {
        return progressed;
      }

      if (progressed.value.state === 'failed' || progressed.value.state === 'cancelled') {
        return err({
          code: 'provider_rejected',
          provider: provider.descriptor.id,
          message: `The provider reported that the job ${progressed.value.state}.`,
          recovery: {
            remediation:
              'Adjust the prompt or the reference images, then run the job again. The provider log has the specific reason.',
            retry: 'changed_request',
          },
        });
      }

      if (progressed.value.state === 'succeeded') {
        const completed = await provider.complete(submission, model, context);
        if (!completed.ok) {
          return completed;
        }
        return ok({
          artifacts: completed.value.artifacts,
          providerJobId: progressed.value.providerJobId,
        });
      }
    }

    return err({
      code: 'provider_timeout',
      provider: provider.descriptor.id,
      elapsedMs: this.deps.pollIntervalMs * this.deps.maxPollAttempts,
      message: `The job did not finish within ${this.deps.maxPollAttempts} polls.`,
      recovery: {
        remediation:
          'The provider may still be working. Check the provider dashboard for the job, or raise the poll ceiling and run it again.',
        retry: 'changed_request',
      },
    });
  }

  private async updateProgress(jobId: string, progress: number): Promise<void> {
    const job = await this.deps.jobs.get(jobId);
    if (!job || job.state === 'succeeded' || job.state === 'failed') {
      return;
    }
    await this.deps.jobs.put(jobId, {
      ...job,
      state: 'running',
      progress,
      updatedAt: new Date().toISOString(),
    });
  }
}
