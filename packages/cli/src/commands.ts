import {
  ALL_OPERATIONS,
  type AdCampaign,
  type Artifact,
  type AspectRatio,
  type CameraDirection,
  type CameraMovement,
  type Framing,
  type FreeFieldApi,
  type FreeFieldError,
  type GenerationOperation,
  type GenerationRequestInput,
  type Job,
  type Lens,
  type ReferenceInput,
  type Resolution,
  type Result,
} from '@freefield/core';

import {
  formatAdCampaign,
  formatAdCampaigns,
  formatArtifacts,
  formatCharacters,
  formatCredentials,
  formatError,
  formatJob,
  formatJobs,
  formatModels,
  formatProject,
  formatProjects,
  formatProviders,
  formatStats,
  formatStyles,
  print,
  printJson,
} from './format.js';

export class CommandFailure extends Error {
  readonly error: FreeFieldError;

  constructor(error: FreeFieldError) {
    super(error.message);
    this.name = 'CommandFailure';
    this.error = error;
  }
}

function fail(error: FreeFieldError): never {
  throw new CommandFailure(error);
}

function invalidRequest(
  field: string,
  message: string,
  remediation: string,
): FreeFieldError {
  return {
    code: 'invalid_request',
    field,
    message,
    recovery: {
      remediation,
      retry: 'changed_request',
    },
  };
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.from(chunk as Buffer));
  }
  return Buffer.concat(chunks).toString('utf8').trim();
}

const JOB_READ_ATTEMPTS = 5;
const JOB_READ_BACKOFF_MS = 200;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readJob(
  read: () => Promise<Result<Job, FreeFieldError>>,
): Promise<Result<Job, FreeFieldError>> {
  for (let attempt = 0; attempt < JOB_READ_ATTEMPTS; attempt += 1) {
    const job = await read();
    if (job.ok || job.error.code !== 'job_not_found') {
      return job;
    }
    await delay(JOB_READ_BACKOFF_MS * (attempt + 1));
  }
  return read();
}

async function artifactsById(
  api: FreeFieldApi,
  artifactIds: readonly string[],
): Promise<Artifact[]> {
  const artifacts: Artifact[] = [];
  for (const artifactId of artifactIds) {
    const found = await api.getArtifact(artifactId);
    if (found.ok) {
      artifacts.push(found.value);
    }
  }
  return artifacts;
}

function providerBreakdown(
  jobs: readonly Job[],
): Array<{
  provider: string;
  jobs: number;
  succeeded: number;
  failed: number;
  costUsd: number;
}> {
  const breakdown = new Map<
    string,
    { provider: string; jobs: number; succeeded: number; failed: number; costUsd: number }
  >();
  for (const job of jobs) {
    const entry = breakdown.get(job.provider) ?? {
      provider: job.provider,
      jobs: 0,
      succeeded: 0,
      failed: 0,
      costUsd: 0,
    };
    entry.jobs += 1;
    if (job.state === 'succeeded') {
      entry.succeeded += 1;
    }
    if (job.state === 'failed') {
      entry.failed += 1;
    }
    entry.costUsd += job.costUsd ?? 0;
    breakdown.set(job.provider, entry);
  }
  return [...breakdown.values()].sort((left, right) => right.jobs - left.jobs);
}

export interface ModelsOptions {
  operation?: string;
  provider?: string;
  anime?: boolean;
  modality?: string;
  json?: boolean;
}

export async function modelsCommand(
  api: FreeFieldApi,
  options: ModelsOptions,
): Promise<void> {
  let modality: 'image' | 'video' | undefined;
  if (options.modality !== undefined) {
    if (options.modality !== 'image' && options.modality !== 'video') {
      fail(
        invalidRequest(
          'modality',
          `${options.modality} is not a known modality.`,
          'Use image or video.',
        ),
      );
    }
    modality = options.modality;
  }
  const models = api.listModels({
    ...(options.operation !== undefined ? { operation: options.operation } : {}),
    ...(options.provider !== undefined ? { provider: options.provider } : {}),
    ...(options.anime === true ? { animeOnly: true } : {}),
    ...(modality !== undefined ? { modality } : {}),
  });
  if (options.json === true) {
    printJson({ count: models.length, models });
    return;
  }
  print(formatModels(models));
}

export async function providersCommand(
  api: FreeFieldApi,
  options: { json?: boolean } = {},
): Promise<void> {
  const providers = api.listProviders();
  const credentials = await api.listCredentials();
  const stored = new Set(credentials.map((record) => record.provider));
  if (options.json === true) {
    printJson({
      count: providers.length,
      providers: providers.map((provider) => ({
        id: provider.id,
        label: provider.label,
        requiresKey: provider.requiresKey,
        hasKey: stored.has(provider.id),
        keyUrl: provider.keyUrl,
        models: provider.models.length,
      })),
    });
    return;
  }
  print(formatProviders(providers, stored));
}

export async function keysListCommand(
  api: FreeFieldApi,
  options: { json?: boolean } = {},
): Promise<void> {
  const credentials = await api.listCredentials();
  if (options.json === true) {
    printJson({ count: credentials.length, credentials });
    return;
  }
  print(formatCredentials(credentials));
}

export async function keysSetCommand(
  api: FreeFieldApi,
  provider: string,
  secret: string | undefined,
  useStdin: boolean,
): Promise<void> {
  const value = useStdin ? await readStdin() : secret;
  if (value === undefined || value.trim().length === 0) {
    fail(
      invalidRequest(
        'secret',
        'No key was given.',
        'Pass the key as the second argument, or pipe it in with --stdin.',
      ),
    );
  }
  const stored = await api.setCredential(provider, value);
  if (!stored.ok) {
    fail(stored.error);
  }
  print(`stored ${stored.value.provider} ${stored.value.keyHint} (${stored.value.status})`);
}

export async function keysRemoveCommand(
  api: FreeFieldApi,
  provider: string,
): Promise<void> {
  const removed = await api.removeCredential(provider);
  if (!removed.ok) {
    fail(removed.error);
  }
  print(
    removed.value
      ? `removed the ${provider} key`
      : `no ${provider} key was stored`,
  );
}

export async function keysValidateCommand(
  api: FreeFieldApi,
  provider: string,
): Promise<void> {
  const checked = await api.validateCredential(provider);
  if (!checked.ok) {
    fail(checked.error);
  }
  print(
    `${checked.value.provider} ${checked.value.keyHint} is ${checked.value.status}${
      checked.value.message === undefined ? '' : `: ${checked.value.message}`
    }`,
  );
}

export interface GenerateOptions {
  prompt: string;
  operation: string;
  model?: string;
  fallback?: string;
  duration?: number;
  ratio?: string;
  resolution?: string;
  seed?: number;
  style?: string;
  intent?: string;
  ref: string[];
  negative?: string;
  cameraMovement?: string;
  cameraLens?: string;
  cameraFraming?: string;
  extra?: string;
  label?: string;
  wait?: boolean;
  json?: boolean;
}

export async function generateCommand(
  api: FreeFieldApi,
  options: GenerateOptions,
): Promise<void> {
  const operation = options.operation as GenerationOperation;
  if (!ALL_OPERATIONS.includes(operation)) {
    fail(
      invalidRequest(
        'operation',
        `${options.operation} is not a known operation.`,
        `Use one of: ${ALL_OPERATIONS.join(', ')}.`,
      ),
    );
  }

  let intent: 'general' | 'anime' | undefined;
  if (options.intent !== undefined) {
    if (options.intent !== 'general' && options.intent !== 'anime') {
      fail(
        invalidRequest(
          'intent',
          `${options.intent} is not a known intent.`,
          'Use general or anime.',
        ),
      );
    }
    intent = options.intent;
  }

  let extra: Record<string, unknown> | undefined;
  if (options.extra !== undefined) {
    try {
      const parsed: unknown = JSON.parse(options.extra);
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
        fail(
          invalidRequest(
            'extra',
            'The extra payload is not a JSON object.',
            'Pass a JSON object, for example --extra \'{"lora_url":"https://example.com/lora.safetensors"}\'.',
          ),
        );
      }
      extra = parsed as Record<string, unknown>;
    } catch (cause) {
      fail(
        invalidRequest(
          'extra',
          `The extra payload is not valid JSON: ${
            cause instanceof Error ? cause.message : String(cause)
          }`,
          'Pass a JSON object, for example --extra \'{"lora_url":"https://example.com/lora.safetensors"}\'.',
        ),
      );
    }
  }

  const references: ReferenceInput[] = options.ref.map((path) => ({
    role: 'subject' as const,
    source: { kind: 'path' as const, path },
  }));

  const camera: CameraDirection | undefined =
    options.cameraMovement === undefined &&
    options.cameraLens === undefined &&
    options.cameraFraming === undefined
      ? undefined
      : {
          ...(options.cameraMovement !== undefined
            ? { movement: options.cameraMovement as CameraMovement }
            : {}),
          ...(options.cameraLens !== undefined
            ? { lens: options.cameraLens as Lens }
            : {}),
          ...(options.cameraFraming !== undefined
            ? { framing: options.cameraFraming as Framing }
            : {}),
        };

  const fallback =
    options.fallback === undefined
      ? undefined
      : options.fallback
          .split(',')
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0);

  const request: GenerationRequestInput = {
    operation,
    prompt: options.prompt,
    ...(options.negative !== undefined ? { negativePrompt: options.negative } : {}),
    ...(options.model !== undefined ? { modelId: options.model } : {}),
    ...(fallback !== undefined && fallback.length > 0 ? { fallback } : {}),
    ...(options.duration !== undefined ? { durationSeconds: options.duration } : {}),
    ...(options.ratio !== undefined
      ? { aspectRatio: options.ratio as AspectRatio }
      : {}),
    ...(options.resolution !== undefined
      ? { resolution: options.resolution as Resolution }
      : {}),
    ...(options.seed !== undefined ? { seed: options.seed } : {}),
    ...(options.style !== undefined ? { style: options.style } : {}),
    ...(intent !== undefined ? { intent } : {}),
    ...(camera !== undefined ? { camera } : {}),
    ...(references.length > 0 ? { references } : {}),
    ...(extra !== undefined ? { extra } : {}),
    ...(options.label !== undefined ? { label: options.label } : {}),
  };

  const created = await api.generate(request);
  if (!created.ok) {
    fail(created.error);
  }

  if (options.wait !== true) {
    if (options.json === true) {
      printJson({ job: created.value });
      return;
    }
    print(formatJob(created.value));
    return;
  }

  const finished = await readJob(() => api.waitForJob(created.value.id));
  if (!finished.ok) {
    fail(finished.error);
  }
  const artifacts = await artifactsById(
    api,
    finished.value.artifacts.map((reference) => reference.id),
  );
  if (options.json === true) {
    printJson({ job: finished.value, artifacts });
  } else {
    print(formatJob(finished.value, artifacts));
  }
  if (finished.value.state === 'failed' && finished.value.error !== undefined) {
    fail(finished.value.error);
  }
}

export interface JobsOptions {
  state?: string;
  limit?: number;
  json?: boolean;
}

export async function jobsCommand(
  api: FreeFieldApi,
  options: JobsOptions,
): Promise<void> {
  const jobs = await api.listJobs({
    ...(options.state !== undefined ? { state: options.state } : {}),
    ...(options.limit !== undefined ? { limit: options.limit } : {}),
  });
  if (options.json === true) {
    printJson({ count: jobs.length, jobs });
    return;
  }
  print(formatJobs(jobs));
}

export async function jobGetCommand(api: FreeFieldApi, jobId: string): Promise<void> {
  const job = await readJob(() => api.getJob(jobId));
  if (!job.ok) {
    fail(job.error);
  }
  const artifacts = await artifactsById(
    api,
    job.value.artifacts.map((reference) => reference.id),
  );
  print(formatJob(job.value, artifacts));
}

export async function jobWaitCommand(api: FreeFieldApi, jobId: string): Promise<void> {
  const finished = await readJob(() => api.waitForJob(jobId));
  if (!finished.ok) {
    fail(finished.error);
  }
  const artifacts = await artifactsById(
    api,
    finished.value.artifacts.map((reference) => reference.id),
  );
  print(formatJob(finished.value, artifacts));
  if (finished.value.state === 'failed' && finished.value.error !== undefined) {
    fail(finished.value.error);
  }
}

export async function jobCancelCommand(api: FreeFieldApi, jobId: string): Promise<void> {
  const job = await api.cancelJob(jobId);
  if (!job.ok) {
    fail(job.error);
  }
  print(formatJob(job.value));
}

export async function artifactsCommand(
  api: FreeFieldApi,
  options: { limit?: number; json?: boolean } = {},
): Promise<void> {
  const artifacts = await api.listArtifacts(options.limit);
  if (options.json === true) {
    printJson({ count: artifacts.length, artifacts });
    return;
  }
  print(formatArtifacts(artifacts));
}

export async function charactersCommand(
  api: FreeFieldApi,
  options: { json?: boolean } = {},
): Promise<void> {
  const characters = await api.listCharacters();
  if (options.json === true) {
    printJson({ count: characters.length, characters });
    return;
  }
  print(formatCharacters(characters));
}

export interface CharacterCreateOptions {
  name: string;
  kind: string;
  description: string;
  style?: string;
  refArtifact: string[];
}

const CHARACTER_KINDS = ['human', 'anime', 'product', 'creature'] as const;

export async function characterCreateCommand(
  api: FreeFieldApi,
  options: CharacterCreateOptions,
): Promise<void> {
  if (!CHARACTER_KINDS.includes(options.kind as (typeof CHARACTER_KINDS)[number])) {
    fail(
      invalidRequest(
        'kind',
        `${options.kind} is not a known character kind.`,
        `Use one of: ${CHARACTER_KINDS.join(', ')}.`,
      ),
    );
  }
  const created = await api.createCharacter({
    name: options.name,
    kind: options.kind as (typeof CHARACTER_KINDS)[number],
    description: options.description,
    ...(options.style !== undefined ? { styleId: options.style } : {}),
    ...(options.refArtifact.length > 0
      ? { referenceArtifactIds: options.refArtifact }
      : {}),
  });
  if (!created.ok) {
    fail(created.error);
  }
  print(
    `character ${created.value.id} ${created.value.name} (${created.value.kind})`,
  );
}

export async function characterSheetCommand(
  api: FreeFieldApi,
  characterId: string,
  styleId: string,
): Promise<void> {
  const sheet = await api.buildCharacterSheet(characterId, styleId);
  if (!sheet.ok) {
    fail(sheet.error);
  }
  const artifacts = await artifactsById(
    api,
    sheet.value.views.map((view) => view.artifactId),
  );
  print(
    [
      `character ${sheet.value.character.id} ${sheet.value.character.name}`,
      `style     ${styleId}`,
      `views     ${sheet.value.views.length}`,
      ...artifacts.map(
        (artifact) => `  ${artifact.id}  ${artifact.kind}  ${artifact.uri}`,
      ),
    ].join('\n'),
  );
}

export async function projectsCommand(
  api: FreeFieldApi,
  options: { json?: boolean } = {},
): Promise<void> {
  const projects = await api.listProjects();
  if (options.json === true) {
    printJson({ count: projects.length, projects });
    return;
  }
  print(formatProjects(projects));
}

export interface ProjectCreateOptions {
  title: string;
  shot: string[];
  ratio?: string;
  resolution?: string;
  character?: string;
  style?: string;
  model?: string;
}

export async function projectCreateCommand(
  api: FreeFieldApi,
  options: ProjectCreateOptions,
): Promise<void> {
  const created = await api.createProject({
    title: options.title,
    shots: options.shot.map((prompt) => ({ prompt })),
    ...(options.ratio !== undefined
      ? { aspectRatio: options.ratio as AspectRatio }
      : {}),
    ...(options.resolution !== undefined
      ? { resolution: options.resolution as Resolution }
      : {}),
    ...(options.character !== undefined ? { characterId: options.character } : {}),
    ...(options.style !== undefined ? { styleId: options.style } : {}),
    ...(options.model !== undefined ? { modelId: options.model } : {}),
  });
  if (!created.ok) {
    fail(created.error);
  }
  print(formatProject(created.value));
}

export async function projectRenderCommand(
  api: FreeFieldApi,
  projectId: string,
): Promise<void> {
  const rendered = await api.renderProject(projectId);
  if (!rendered.ok) {
    fail(rendered.error);
  }
  print(formatProject(rendered.value));
}

export async function projectAssembleCommand(
  api: FreeFieldApi,
  projectId: string,
): Promise<void> {
  const assembled = await api.assembleProject(projectId);
  if (!assembled.ok) {
    fail(assembled.error);
  }
  print(
    `${assembled.value.uri}  ${assembled.value.mimeType}  ${
      assembled.value.bytes ?? 0
    } B`,
  );
}

export async function stylesCommand(
  api: FreeFieldApi,
  options: { json?: boolean } = {},
): Promise<void> {
  const styles = api.listStyles();
  if (options.json === true) {
    printJson({ count: styles.length, styles });
    return;
  }
  print(formatStyles(styles));
}

export async function statsCommand(
  api: FreeFieldApi,
  options: { json?: boolean } = {},
): Promise<void> {
  const summary = await api.stats();
  const jobs = await api.listJobs();
  const providers = providerBreakdown(jobs);
  if (options.json === true) {
    printJson({
      jobs: summary.jobs,
      succeeded: summary.succeeded,
      failed: summary.failed,
      successRate: summary.jobs === 0 ? 0 : summary.succeeded / summary.jobs,
      costUsd: summary.costUsd,
      providers,
    });
    return;
  }
  print(formatStats(summary, providers));
}

export async function adsCommand(
  api: FreeFieldApi,
  options: { json?: boolean } = {},
): Promise<void> {
  const campaigns = await api.listAdCampaigns();
  if (options.json === true) {
    printJson({ count: campaigns.length, campaigns });
    return;
  }
  print(formatAdCampaigns(campaigns));
}

export interface AdCreateOptions {
  name?: string;
  product: string;
  variant: string[];
  angle?: string;
  ref: string[];
  ratio?: string;
  style?: string;
  model?: string;
  mode: string;
  json?: boolean;
}

const AD_MODES = {
  image: 'image.generate',
  video: 'video.image_to_video',
} as const;

/**
 * One repeatable flag carries both the hook line and its angle.
 *
 * "the drop that changed my routine::problem solution" is one variant with a
 * problem-solution angle. A bare "the drop" takes the campaign wide angle.
 */
export function parseAdVariant(
  raw: string,
  fallbackAngle: string | undefined,
): { hook: string; angle?: string } {
  const separator = raw.indexOf('::');
  if (separator === -1) {
    const hook = raw.trim();
    return {
      hook,
      ...(fallbackAngle !== undefined ? { angle: fallbackAngle } : {}),
    };
  }
  const hook = raw.slice(0, separator).trim();
  const angle = raw.slice(separator + 2).trim();
  return {
    hook,
    ...(angle.length > 0 ? { angle } : {}),
  };
}

export async function adCreateCommand(
  api: FreeFieldApi,
  options: AdCreateOptions,
): Promise<void> {
  const mode = options.mode as keyof typeof AD_MODES;
  if (!(mode in AD_MODES)) {
    fail(
      invalidRequest(
        'mode',
        `${options.mode} is not a known campaign mode.`,
        'Use image or video.',
      ),
    );
  }

  const variants = options.variant.map((raw) =>
    parseAdVariant(raw, options.angle),
  );

  const references: ReferenceInput[] = options.ref.map((path) => ({
    role: 'product' as const,
    source: { kind: 'path' as const, path },
  }));

  const created = await api.createAdCampaign({
    name: options.name ?? '',
    productDescription: options.product,
    variants,
    references,
    operation: AD_MODES[mode],
    ...(options.ratio !== undefined
      ? { aspectRatio: options.ratio as AspectRatio }
      : {}),
    ...(options.model !== undefined ? { modelId: options.model } : {}),
    ...(options.style !== undefined ? { styleId: options.style } : {}),
  });
  if (!created.ok) {
    fail(created.error);
  }
  if (options.json === true) {
    printJson({ campaign: created.value });
    return;
  }
  print(formatAdCampaign(created.value));
}

export async function adGetCommand(
  api: FreeFieldApi,
  campaignId: string,
  options: { json?: boolean } = {},
): Promise<void> {
  const campaign = await api.getAdCampaign(campaignId);
  if (!campaign.ok) {
    fail(campaign.error);
  }
  const artifacts = await artifactsById(
    api,
    campaign.value.variants.flatMap((variant) =>
      variant.artifactId === undefined ? [] : [variant.artifactId],
    ),
  );
  if (options.json === true) {
    printJson({ campaign: campaign.value, artifacts });
    return;
  }
  print(formatAdCampaign(campaign.value, artifacts));
}

export async function adRenderCommand(
  api: FreeFieldApi,
  campaignId: string,
  options: { json?: boolean } = {},
): Promise<void> {
  const rendered = await api.renderAdCampaign(campaignId);
  if (!rendered.ok) {
    fail(rendered.error);
  }
  const artifacts = await artifactsById(
    api,
    rendered.value.variants.flatMap((variant) =>
      variant.artifactId === undefined ? [] : [variant.artifactId],
    ),
  );
  if (options.json === true) {
    printJson({ campaign: rendered.value, artifacts });
    return;
  }
  print(formatAdCampaign(rendered.value, artifacts));
}

export { formatError };
