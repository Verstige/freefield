import { z } from 'zod';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

import type {
  AspectRatio,
  Artifact,
  CameraDirection,
  CameraMovement,
  Framing,
  FreeFieldApi,
  FreeFieldError,
  GenerationRequestInput,
  Job,
  Lens,
  ModelDescriptor,
  ReferenceInput,
  ReferenceSource,
  Resolution,
  Result,
} from '@freefield/core';

export interface ToolMeta {
  readonly name: string;
  readonly title: string;
  readonly description: string;
}

export interface ToolDescriptor {
  readonly title: string;
  readonly description: string;
}

export const TOOL_META = {
  list_models: {
    title: 'List models',
    description:
      'List the models this studio can run, filtered by operation, provider or anime affinity - individual model descriptors, not the provider adapters that serve them.',
  },
  describe_model: {
    title: 'Describe model',
    description:
      'Show the capability and price of one model, including what it will not accept - a single model id, not the whole catalogue that list_models returns.',
  },
  list_providers: {
    title: 'List providers',
    description:
      'List the provider adapters and whether a key is stored for each - the adapters themselves, not the stored keys that list_credentials returns.',
  },
  list_credentials: {
    title: 'List credentials',
    description:
      'List the stored provider keys as redacted records - only providers that already hold a key, and never the secret itself.',
  },
  set_credential: {
    title: 'Store credential',
    description:
      'Store a provider API key in the local vault, overwriting any previous key for that provider - a write that never contacts the provider, unlike validate_credential.',
  },
  remove_credential: {
    title: 'Remove credential',
    description:
      'Delete a stored provider key from the local vault - a removal that returns no secret, unlike set_credential which stores one.',
  },
  validate_credential: {
    title: 'Validate credential',
    description:
      'Check a stored provider key against the provider and record whether it works - a read that contacts the provider, unlike set_credential which only writes.',
  },
  create_generation: {
    title: 'Start generation',
    description:
      'Start one image or video generation and return the job - it starts work and returns immediately, unlike get_job which only reads state.',
  },
  get_job: {
    title: 'Read job',
    description:
      "Read one job's state, attempts, artifacts and failure reason - one job id, unlike list_jobs which returns many jobs without failure detail.",
  },
  list_jobs: {
    title: 'List jobs',
    description:
      'List recent jobs with their state, model and artifact count - many jobs without one job attempts or failure reason, which get_job returns.',
  },
  cancel_job: {
    title: 'Cancel job',
    description:
      "Cancel a running job - it changes a job's state, unlike get_job which only reads it.",
  },
  list_artifacts: {
    title: 'List artifacts',
    description:
      'List the artifacts this studio produced, newest first - produced files, unlike list_jobs which returns jobs.',
  },
  list_styles: {
    title: 'List styles',
    description:
      'List the anime style presets that can be applied to a prompt or a character - presets, unlike list_models which returns models.',
  },
  create_character: {
    title: 'Create character',
    description:
      'Create a reusable character identity that later generations reference - an identity record, unlike create_project which stores a shot list.',
  },
  build_character_sheet: {
    title: 'Build character sheet',
    description:
      'Render a character sheet across five angles for one style - it generates images and updates the character, unlike create_character which stores only the identity.',
  },
  list_characters: {
    title: 'List characters',
    description:
      'List the character identities this studio knows - identities, unlike list_artifacts which returns produced files.',
  },
  create_project: {
    title: 'Create project',
    description:
      'Create a multi-shot project for Cinema Studio - a stored shot list that renders nothing, unlike render_project which produces images and clips.',
  },
  render_project: {
    title: 'Render project',
    description:
      'Render every shot of a project: a keyframe image then an image-to-video clip for each - it produces the images and clips, unlike create_project which only stores the shot list.',
  },
  assemble_project: {
    title: 'Assemble project',
    description:
      'Stitch the rendered shots of a project into one video file - it concatenates clips that already exist, unlike render_project which generates them.',
  },
  list_projects: {
    title: 'List projects',
    description:
      'List the projects this studio knows - shot lists, unlike list_characters which returns identities.',
  },
  list_ad_campaigns: {
    title: 'List ad campaigns',
    description:
      'List the ad campaigns this studio knows - campaigns, unlike list_projects which returns shot lists.',
  },
  create_ad_campaign: {
    title: 'Create ad campaign',
    description:
      'Create an ad campaign from a product description and a set of hook lines - it stores the campaign and renders nothing, unlike render_ad_campaign which produces the shots.',
  },
  get_ad_campaign: {
    title: 'Read ad campaign',
    description:
      'Read one ad campaign with the state and artifact of every variant - one campaign id, unlike list_ad_campaigns which returns many campaigns.',
  },
  render_ad_campaign: {
    title: 'Render ad campaign',
    description:
      'Render every variant of an ad campaign: a product shot, then a clip from that shot in video mode - it produces the images and clips, unlike create_ad_campaign which only stores the campaign.',
  },
  stats: {
    title: 'Studio stats',
    description:
      'Report job counts, success rate and spend by provider - aggregates over every job, unlike list_jobs which returns recent jobs one by one.',
  },
} as const satisfies Record<string, ToolDescriptor>;

export const TOOL_CATALOGUE: readonly ToolMeta[] = Object.entries(TOOL_META).map(
  ([name, meta]) => ({ name, ...meta }),
);

const referenceRoleSchema = z.enum([
  'subject',
  'character',
  'style',
  'scene',
  'pose',
  'first_frame',
  'last_frame',
  'product',
  'logo',
  'mask',
  'audio',
]);

const referenceSourceSchema = z.enum(['path', 'url', 'artifact']);

const referenceSchema = z.object({
  role: referenceRoleSchema,
  source: referenceSourceSchema,
  path: z.string().optional(),
  url: z.string().optional(),
  artifactId: z.string().optional(),
});

const cameraSchema = z.object({
  movement: z.string().optional(),
  lens: z.string().optional(),
  framing: z.string().optional(),
  depthOfField: z.boolean().optional(),
  lighting: z.string().optional(),
});

type ReferenceShape = z.infer<typeof referenceSchema>;
type CameraShape = z.infer<typeof cameraSchema>;

function success(payload: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    structuredContent: payload,
  };
}

function failure(error: FreeFieldError): CallToolResult {
  const payload = {
    error: {
      code: error.code,
      message: error.message,
      recovery: error.recovery,
    },
  };
  return {
    content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
    isError: true,
    structuredContent: payload,
  };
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

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function cameraOf(camera: CameraShape): CameraDirection {
  return {
    ...(camera.movement !== undefined
      ? { movement: camera.movement as CameraMovement }
      : {}),
    ...(camera.lens !== undefined ? { lens: camera.lens as Lens } : {}),
    ...(camera.framing !== undefined ? { framing: camera.framing as Framing } : {}),
    ...(camera.depthOfField !== undefined ? { depthOfField: camera.depthOfField } : {}),
    ...(camera.lighting !== undefined ? { lighting: camera.lighting } : {}),
  };
}

function referencesOf(
  shapes: readonly ReferenceShape[],
): Result<readonly ReferenceInput[], FreeFieldError> {
  const references: ReferenceInput[] = [];
  for (const shape of shapes) {
    let source: ReferenceSource;
    if (shape.source === 'path') {
      if (shape.path === undefined || shape.path.length === 0) {
        return {
          ok: false,
          error: invalidRequest(
            'references.path',
            'A reference with source "path" needs a path.',
            'Give the reference a path, or change its source to url or artifact.',
          ),
        };
      }
      source = { kind: 'path', path: shape.path };
    } else if (shape.source === 'url') {
      if (shape.url === undefined || shape.url.length === 0) {
        return {
          ok: false,
          error: invalidRequest(
            'references.url',
            'A reference with source "url" needs a url.',
            'Give the reference a url, or change its source to path or artifact.',
          ),
        };
      }
      source = { kind: 'url', url: shape.url };
    } else {
      if (shape.artifactId === undefined || shape.artifactId.length === 0) {
        return {
          ok: false,
          error: invalidRequest(
            'references.artifactId',
            'A reference with source "artifact" needs an artifactId.',
            'Give the reference an artifactId, or change its source to path or url.',
          ),
        };
      }
      source = { kind: 'artifact', artifactId: shape.artifactId };
    }
    references.push({ role: shape.role, source });
  }
  return { ok: true, value: references };
}

const JOB_READ_ATTEMPTS = 5;
const JOB_READ_BACKOFF_MS = 200;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A job id this process just created always exists, so a not-found read is a
 * transient miss against the store rather than a refusal. The store rewrites
 * the record while the runner works, and a read that lands inside that write
 * sees a half-written file.
 */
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

async function artifactsOf(api: FreeFieldApi, job: Job): Promise<Artifact[]> {
  return artifactsById(
    api,
    job.artifacts.map((reference) => reference.id),
  );
}

function coverageOf(models: readonly ModelDescriptor[]): Array<{
  provider: string;
  models: number;
  modalities: string[];
  operations: string[];
}> {
  const byProvider = new Map<string, ModelDescriptor[]>();
  for (const model of models) {
    const bucket = byProvider.get(model.provider);
    if (bucket === undefined) {
      byProvider.set(model.provider, [model]);
    } else {
      bucket.push(model);
    }
  }
  return [...byProvider.entries()].map(([provider, entries]) => ({
    provider,
    models: entries.length,
    modalities: unique(entries.map((entry) => entry.modality)).sort(),
    operations: unique(entries.flatMap((entry) => entry.capabilities.operations)).sort(),
  }));
}

function refusalsOf(model: ModelDescriptor, catalogue: readonly ModelDescriptor[]): {
  operations: string[];
  referenceRoles: string[];
  durations: number[];
  aspectRatios: string[];
  resolutions: string[];
  negativePrompt: boolean;
  seed: boolean;
  cameraControl: boolean;
  audio: boolean;
} {
  const unionOperations = unique(
    catalogue.flatMap((entry) => entry.capabilities.operations),
  );
  const unionRoles = unique(
    catalogue.flatMap((entry) => entry.capabilities.references.roles),
  );
  const unionDurations = unique(
    catalogue.flatMap((entry) => entry.capabilities.durations),
  ).sort((left: number, right: number) => left - right);
  const unionRatios = unique(
    catalogue.flatMap((entry) => entry.capabilities.aspectRatios),
  );
  const unionResolutions = unique(
    catalogue.flatMap((entry) => entry.capabilities.resolutions),
  );
  const capabilities = model.capabilities;
  return {
    operations: unionOperations.filter((operation) => !capabilities.operations.includes(operation as never)),
    referenceRoles: unionRoles.filter((role) => !capabilities.references.roles.includes(role as never)),
    durations:
      capabilities.durations.length === 0
        ? []
        : unionDurations.filter((duration) => !capabilities.durations.includes(duration)),
    aspectRatios:
      capabilities.aspectRatios.length === 0
        ? []
        : unionRatios.filter((ratio) => !capabilities.aspectRatios.includes(ratio as never)),
    resolutions:
      capabilities.resolutions.length === 0
        ? []
        : unionResolutions.filter((resolution) => !capabilities.resolutions.includes(resolution as never)),
    negativePrompt: !capabilities.supportsNegativePrompt,
    seed: !capabilities.supportsSeed,
    cameraControl: !capabilities.supportsCameraControl,
    audio: !capabilities.supportsAudio,
  };
}

function providerBreakdown(jobs: readonly Job[]): Array<{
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

export function registerTools(server: McpServer, api: FreeFieldApi): void {
  server.registerTool(
    'list_models',
    {
      title: TOOL_META.list_models.title,
      description: TOOL_META.list_models.description,
      inputSchema: {
        operation: z.string().optional(),
        provider: z.string().optional(),
        animeOnly: z.boolean().optional(),
        modality: z.enum(['image', 'video']).optional(),
      },
    },
    async (args) => {
      const models = api.listModels({
        ...(args.operation !== undefined ? { operation: args.operation } : {}),
        ...(args.provider !== undefined ? { provider: args.provider } : {}),
        ...(args.animeOnly !== undefined ? { animeOnly: args.animeOnly } : {}),
        ...(args.modality !== undefined ? { modality: args.modality } : {}),
      });
      return success({
        count: models.length,
        models,
        coverage: coverageOf(models),
      });
    },
  );

  server.registerTool(
    'describe_model',
    {
      title: TOOL_META.describe_model.title,
      description: TOOL_META.describe_model.description,
      inputSchema: {
        modelId: z.string(),
      },
    },
    async (args) => {
      const described = await api.describeModel(args.modelId);
      if (!described.ok) {
        return failure(described.error);
      }
      const model = described.value;
      return success({
        model,
        price: {
          ...(model.costPerImageUsd !== undefined
            ? { perImageUsd: model.costPerImageUsd }
            : {}),
          ...(model.costPerSecondUsd !== undefined
            ? { perSecondUsd: model.costPerSecondUsd }
            : {}),
        },
        accepts: {
          operations: model.capabilities.operations,
          referenceRoles: model.capabilities.references.roles,
          maxReferences: model.capabilities.references.max,
          durations: model.capabilities.durations,
          aspectRatios: model.capabilities.aspectRatios,
          resolutions: model.capabilities.resolutions,
          negativePrompt: model.capabilities.supportsNegativePrompt,
          seed: model.capabilities.supportsSeed,
          cameraControl: model.capabilities.supportsCameraControl,
          audio: model.capabilities.supportsAudio,
          styles: model.capabilities.styles,
        },
        willNotAccept: refusalsOf(model, api.listModels()),
      });
    },
  );

  server.registerTool(
    'list_providers',
    {
      title: TOOL_META.list_providers.title,
      description: TOOL_META.list_providers.description,
      inputSchema: {},
    },
    async () => {
      const credentials = await api.listCredentials();
      const stored = new Set(credentials.map((record) => record.provider));
      const providers = api.listProviders().map((provider) => ({
        id: provider.id,
        label: provider.label,
        requiresKey: provider.requiresKey,
        hasKey: stored.has(provider.id),
        keyUrl: provider.keyUrl,
        keyHint: provider.keyHint,
        keyScopes: provider.keyScopes ?? [],
        models: provider.models.length,
        modalities: unique(provider.models.map((model) => model.modality)).sort(),
        operations: unique(
          provider.models.flatMap((model) => model.capabilities.operations),
        ).sort(),
      }));
      return success({ count: providers.length, providers });
    },
  );

  server.registerTool(
    'list_credentials',
    {
      title: TOOL_META.list_credentials.title,
      description: TOOL_META.list_credentials.description,
      inputSchema: {},
    },
    async () => {
      const credentials = await api.listCredentials();
      return success({ count: credentials.length, credentials });
    },
  );

  server.registerTool(
    'set_credential',
    {
      title: TOOL_META.set_credential.title,
      description: TOOL_META.set_credential.description,
      inputSchema: {
        provider: z.string(),
        secret: z.string(),
      },
    },
    async (args) => {
      const stored = await api.setCredential(args.provider, args.secret);
      if (!stored.ok) {
        return failure(stored.error);
      }
      return success({ credential: stored.value });
    },
  );

  server.registerTool(
    'remove_credential',
    {
      title: TOOL_META.remove_credential.title,
      description: TOOL_META.remove_credential.description,
      inputSchema: {
        provider: z.string(),
      },
    },
    async (args) => {
      const removed = await api.removeCredential(args.provider);
      if (!removed.ok) {
        return failure(removed.error);
      }
      return success({ provider: args.provider, removed: removed.value });
    },
  );

  server.registerTool(
    'validate_credential',
    {
      title: TOOL_META.validate_credential.title,
      description: TOOL_META.validate_credential.description,
      inputSchema: {
        provider: z.string(),
      },
    },
    async (args) => {
      const checked = await api.validateCredential(args.provider);
      if (!checked.ok) {
        return failure(checked.error);
      }
      return success({
        credential: checked.value,
        valid: checked.value.status === 'valid',
      });
    },
  );

  server.registerTool(
    'create_generation',
    {
      title: TOOL_META.create_generation.title,
      description: TOOL_META.create_generation.description,
      inputSchema: {
        operation: z.enum([
          'image.generate',
          'image.edit',
          'video.generate',
          'video.image_to_video',
          'video.lipsync',
          'video.motion_control',
        ]),
        prompt: z.string(),
        negativePrompt: z.string().optional(),
        modelId: z.string().optional(),
        fallback: z.array(z.string()).optional(),
        durationSeconds: z.number().optional(),
        aspectRatio: z.string().optional(),
        resolution: z.string().optional(),
        seed: z.number().optional(),
        style: z.string().optional(),
        intent: z.enum(['general', 'anime']).optional(),
        camera: cameraSchema.optional(),
        references: z.array(referenceSchema).optional(),
        extra: z.record(z.unknown()).optional(),
        label: z.string().optional(),
        wait: z.boolean().optional(),
      },
    },
    async (args) => {
      const references = referencesOf(args.references ?? []);
      if (!references.ok) {
        return failure(references.error);
      }
      const request: GenerationRequestInput = {
        operation: args.operation,
        prompt: args.prompt,
        ...(args.negativePrompt !== undefined
          ? { negativePrompt: args.negativePrompt }
          : {}),
        ...(args.modelId !== undefined ? { modelId: args.modelId } : {}),
        ...(args.fallback !== undefined ? { fallback: args.fallback } : {}),
        ...(args.durationSeconds !== undefined
          ? { durationSeconds: args.durationSeconds }
          : {}),
        ...(args.aspectRatio !== undefined
          ? { aspectRatio: args.aspectRatio as AspectRatio }
          : {}),
        ...(args.resolution !== undefined
          ? { resolution: args.resolution as Resolution }
          : {}),
        ...(args.seed !== undefined ? { seed: args.seed } : {}),
        ...(args.style !== undefined ? { style: args.style } : {}),
        ...(args.intent !== undefined ? { intent: args.intent } : {}),
        ...(args.camera !== undefined ? { camera: cameraOf(args.camera) } : {}),
        ...(args.references !== undefined ? { references: references.value } : {}),
        ...(args.extra !== undefined ? { extra: args.extra } : {}),
        ...(args.label !== undefined ? { label: args.label } : {}),
      };
      const created = await api.generate(request);
      if (!created.ok) {
        return failure(created.error);
      }
      if (args.wait !== true) {
        return success({ job: created.value });
      }
      const finished = await readJob(() => api.waitForJob(created.value.id));
      if (!finished.ok) {
        return failure(finished.error);
      }
      return success({
        job: finished.value,
        artifacts: await artifactsOf(api, finished.value),
      });
    },
  );

  server.registerTool(
    'get_job',
    {
      title: TOOL_META.get_job.title,
      description: TOOL_META.get_job.description,
      inputSchema: {
        jobId: z.string(),
      },
    },
    async (args) => {
      const job = await readJob(() => api.getJob(args.jobId));
      if (!job.ok) {
        return failure(job.error);
      }
      return success({
        job: job.value,
        artifacts: await artifactsOf(api, job.value),
      });
    },
  );

  server.registerTool(
    'list_jobs',
    {
      title: TOOL_META.list_jobs.title,
      description: TOOL_META.list_jobs.description,
      inputSchema: {
        state: z.string().optional(),
        projectId: z.string().optional(),
        limit: z.number().optional(),
      },
    },
    async (args) => {
      const jobs = await api.listJobs({
        ...(args.state !== undefined ? { state: args.state } : {}),
        ...(args.projectId !== undefined ? { projectId: args.projectId } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {}),
      });
      return success({
        count: jobs.length,
        jobs: jobs.map((job) => ({
          id: job.id,
          state: job.state,
          operation: job.operation,
          provider: job.provider,
          model: job.model,
          artifacts: job.artifacts.length,
          attempts: job.attempts.length,
          costUsd: job.costUsd ?? 0,
          label: job.label,
          projectId: job.projectId,
          createdAt: job.createdAt,
          updatedAt: job.updatedAt,
        })),
      });
    },
  );

  server.registerTool(
    'cancel_job',
    {
      title: TOOL_META.cancel_job.title,
      description: TOOL_META.cancel_job.description,
      inputSchema: {
        jobId: z.string(),
      },
    },
    async (args) => {
      const job = await api.cancelJob(args.jobId);
      if (!job.ok) {
        return failure(job.error);
      }
      return success({ job: job.value, cancelled: job.value.state === 'cancelled' });
    },
  );

  server.registerTool(
    'list_artifacts',
    {
      title: TOOL_META.list_artifacts.title,
      description: TOOL_META.list_artifacts.description,
      inputSchema: {
        limit: z.number().optional(),
      },
    },
    async (args) => {
      const artifacts = await api.listArtifacts(args.limit);
      return success({ count: artifacts.length, artifacts });
    },
  );

  server.registerTool(
    'list_styles',
    {
      title: TOOL_META.list_styles.title,
      description: TOOL_META.list_styles.description,
      inputSchema: {},
    },
    async () => {
      const styles = api.listStyles();
      return success({ count: styles.length, styles });
    },
  );

  server.registerTool(
    'create_character',
    {
      title: TOOL_META.create_character.title,
      description: TOOL_META.create_character.description,
      inputSchema: {
        name: z.string(),
        kind: z.enum(['human', 'anime', 'product', 'creature']),
        description: z.string(),
        styleId: z.string().optional(),
        referenceArtifactIds: z.array(z.string()).optional(),
      },
    },
    async (args) => {
      const created = await api.createCharacter({
        name: args.name,
        kind: args.kind,
        description: args.description,
        ...(args.styleId !== undefined ? { styleId: args.styleId } : {}),
        ...(args.referenceArtifactIds !== undefined
          ? { referenceArtifactIds: args.referenceArtifactIds }
          : {}),
      });
      if (!created.ok) {
        return failure(created.error);
      }
      return success({ character: created.value });
    },
  );

  server.registerTool(
    'build_character_sheet',
    {
      title: TOOL_META.build_character_sheet.title,
      description: TOOL_META.build_character_sheet.description,
      inputSchema: {
        characterId: z.string(),
        styleId: z.string(),
      },
    },
    async (args) => {
      const sheet = await api.buildCharacterSheet(args.characterId, args.styleId);
      if (!sheet.ok) {
        return failure(sheet.error);
      }
      return success({
        character: sheet.value.character,
        views: sheet.value.views,
        artifacts: await artifactsById(
          api,
          sheet.value.views.map((view) => view.artifactId),
        ),
      });
    },
  );

  server.registerTool(
    'list_characters',
    {
      title: TOOL_META.list_characters.title,
      description: TOOL_META.list_characters.description,
      inputSchema: {},
    },
    async () => {
      const characters = await api.listCharacters();
      return success({
        count: characters.length,
        characters: characters.map((character) => ({
          id: character.id,
          name: character.name,
          kind: character.kind,
          description: character.description,
          styleId: character.styleId,
          referenceArtifactIds: character.referenceArtifactIds,
          views: character.views.length,
          createdAt: character.createdAt,
          updatedAt: character.updatedAt,
        })),
      });
    },
  );

  server.registerTool(
    'create_project',
    {
      title: TOOL_META.create_project.title,
      description: TOOL_META.create_project.description,
      inputSchema: {
        title: z.string(),
        shots: z.array(
          z.object({
            prompt: z.string(),
            camera: cameraSchema.optional(),
            durationSeconds: z.number().optional(),
            notes: z.string().optional(),
          }),
        ),
        aspectRatio: z.string().optional(),
        resolution: z.string().optional(),
        characterId: z.string().optional(),
        styleId: z.string().optional(),
        modelId: z.string().optional(),
      },
    },
    async (args) => {
      const created = await api.createProject({
        title: args.title,
        shots: args.shots.map((shot) => ({
          prompt: shot.prompt,
          ...(shot.camera !== undefined ? { camera: cameraOf(shot.camera) } : {}),
          ...(shot.durationSeconds !== undefined
            ? { durationSeconds: shot.durationSeconds }
            : {}),
          ...(shot.notes !== undefined ? { notes: shot.notes } : {}),
        })),
        ...(args.aspectRatio !== undefined
          ? { aspectRatio: args.aspectRatio as AspectRatio }
          : {}),
        ...(args.resolution !== undefined
          ? { resolution: args.resolution as Resolution }
          : {}),
        ...(args.characterId !== undefined ? { characterId: args.characterId } : {}),
        ...(args.styleId !== undefined ? { styleId: args.styleId } : {}),
        ...(args.modelId !== undefined ? { modelId: args.modelId } : {}),
      });
      if (!created.ok) {
        return failure(created.error);
      }
      return success({ project: created.value });
    },
  );

  server.registerTool(
    'render_project',
    {
      title: TOOL_META.render_project.title,
      description: TOOL_META.render_project.description,
      inputSchema: {
        projectId: z.string(),
      },
    },
    async (args) => {
      const rendered = await api.renderProject(args.projectId);
      if (!rendered.ok) {
        return failure(rendered.error);
      }
      return success({ project: rendered.value });
    },
  );

  server.registerTool(
    'assemble_project',
    {
      title: TOOL_META.assemble_project.title,
      description: TOOL_META.assemble_project.description,
      inputSchema: {
        projectId: z.string(),
      },
    },
    async (args) => {
      const assembled = await api.assembleProject(args.projectId);
      if (!assembled.ok) {
        return failure(assembled.error);
      }
      return success({ artifact: assembled.value });
    },
  );

  server.registerTool(
    'list_projects',
    {
      title: TOOL_META.list_projects.title,
      description: TOOL_META.list_projects.description,
      inputSchema: {},
    },
    async () => {
      const projects = await api.listProjects();
      return success({
        count: projects.length,
        projects: projects.map((project) => ({
          id: project.id,
          title: project.title,
          shots: project.shots.length,
          rendered: project.shots.filter((shot) => shot.state === 'rendered').length,
          aspectRatio: project.aspectRatio,
          resolution: project.resolution,
          characterId: project.characterId,
          styleId: project.styleId,
          createdAt: project.createdAt,
          updatedAt: project.updatedAt,
        })),
      });
    },
  );

  server.registerTool(
    'list_ad_campaigns',
    {
      title: TOOL_META.list_ad_campaigns.title,
      description: TOOL_META.list_ad_campaigns.description,
      inputSchema: {},
    },
    async () => {
      const campaigns = await api.listAdCampaigns();
      return success({
        count: campaigns.length,
        campaigns: campaigns.map((campaign) => ({
          id: campaign.id,
          name: campaign.name,
          productDescription: campaign.productDescription,
          operation: campaign.operation,
          aspectRatio: campaign.aspectRatio,
          variants: campaign.variants.length,
          rendered: campaign.variants.filter((variant) => variant.state === 'rendered')
            .length,
          createdAt: campaign.createdAt,
          updatedAt: campaign.updatedAt,
        })),
      });
    },
  );

  server.registerTool(
    'create_ad_campaign',
    {
      title: TOOL_META.create_ad_campaign.title,
      description: TOOL_META.create_ad_campaign.description,
      inputSchema: {
        name: z.string(),
        productDescription: z.string(),
        variants: z.array(
          z.object({
            hook: z.string(),
            angle: z.string().optional(),
            durationSeconds: z.number().optional(),
          }),
        ),
        references: z.array(referenceSchema).optional(),
        operation: z
          .enum(['image.generate', 'video.image_to_video'])
          .default('video.image_to_video'),
        aspectRatio: z.string().optional(),
        modelId: z.string().optional(),
        styleId: z.string().optional(),
      },
    },
    async (args) => {
      const references = referencesOf(args.references ?? []);
      if (!references.ok) {
        return failure(references.error);
      }
      const created = await api.createAdCampaign({
        name: args.name,
        productDescription: args.productDescription,
        variants: args.variants.map((variant) => ({
          hook: variant.hook,
          ...(variant.angle !== undefined ? { angle: variant.angle } : {}),
          ...(variant.durationSeconds !== undefined
            ? { durationSeconds: variant.durationSeconds }
            : {}),
        })),
        references: references.value,
        operation: args.operation,
        ...(args.aspectRatio !== undefined
          ? { aspectRatio: args.aspectRatio as AspectRatio }
          : {}),
        ...(args.modelId !== undefined ? { modelId: args.modelId } : {}),
        ...(args.styleId !== undefined ? { styleId: args.styleId } : {}),
      });
      if (!created.ok) {
        return failure(created.error);
      }
      return success({ campaign: created.value });
    },
  );

  server.registerTool(
    'get_ad_campaign',
    {
      title: TOOL_META.get_ad_campaign.title,
      description: TOOL_META.get_ad_campaign.description,
      inputSchema: {
        campaignId: z.string(),
      },
    },
    async (args) => {
      const campaign = await api.getAdCampaign(args.campaignId);
      if (!campaign.ok) {
        return failure(campaign.error);
      }
      return success({
        campaign: campaign.value,
        artifacts: await artifactsById(
          api,
          campaign.value.variants.flatMap((variant) =>
            variant.artifactId === undefined ? [] : [variant.artifactId],
          ),
        ),
      });
    },
  );

  server.registerTool(
    'render_ad_campaign',
    {
      title: TOOL_META.render_ad_campaign.title,
      description: TOOL_META.render_ad_campaign.description,
      inputSchema: {
        campaignId: z.string(),
      },
    },
    async (args) => {
      const rendered = await api.renderAdCampaign(args.campaignId);
      if (!rendered.ok) {
        return failure(rendered.error);
      }
      return success({
        campaign: rendered.value,
        artifacts: await artifactsById(
          api,
          rendered.value.variants.flatMap((variant) =>
            variant.artifactId === undefined ? [] : [variant.artifactId],
          ),
        ),
      });
    },
  );

  server.registerTool(
    'stats',
    {
      title: TOOL_META.stats.title,
      description: TOOL_META.stats.description,
      inputSchema: {},
    },
    async () => {
      const summary = await api.stats();
      const jobs = await api.listJobs();
      return success({
        jobs: summary.jobs,
        succeeded: summary.succeeded,
        failed: summary.failed,
        successRate: summary.jobs === 0 ? 0 : summary.succeeded / summary.jobs,
        costUsd: summary.costUsd,
        providers: providerBreakdown(jobs),
      });
    },
  );
}
