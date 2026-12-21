import { readFile } from 'node:fs/promises';

import {
  createId,
  err,
  ok,
  type AdCampaign,
  type AdVariant,
  type AnimeStyle,
  type Artifact,
  type CameraDirection,
  type CharacterProfile,
  type CharacterView,
  type CinemaProject,
  type CinemaShot,
  type CredentialRecord,
  type FreeFieldError,
  type GenerationRequest,
  type GenerationRequestInput,
  type Job,
  type ModelDescriptor,
  type ProviderDescriptor,
  type ReferenceInput,
  type Result,
  toGenerationRequest,
} from '../domain/index.js';
import type { GenerationProvider } from '../providers/provider.js';
import { BUILT_IN_PROVIDERS } from '../providers/catalog.js';
import {
  falProvider,
  googleProvider,
  mockProvider,
  openaiProvider,
  replicateProvider,
} from '../providers/index.js';
import { CredentialVault, createSecretStore } from './keyVault.js';
import { GenerationRunner } from './generate.js';
import { concatVideos } from './media.js';
import { selectModels } from './selection.js';
import { ANIME_STYLES, findStyle } from './styles.js';
import {
  ArtifactStore,
  JsonFileCollection,
  ensureDir,
  type FileCollection,
} from './store.js';
import type {
  AdCampaignInput,
  CharacterInput,
  FreeFieldApi,
  FreeFieldOptions,
  GenerationStats,
  JobFilter,
  ModelFilter,
  ProjectInput,
} from './facade.js';

const DEFAULT_POLL_INTERVAL_MS = 2500;
const DEFAULT_MAX_POLL_ATTEMPTS = 240;
const DEFAULT_DOWNLOAD_TIMEOUT_MS = 120_000;

const CHARACTER_VIEWS: readonly CharacterView['angle'][] = [
  'front',
  'three_quarter',
  'profile',
  'back',
  'expression',
];

const VIEW_PROMPTS: Record<CharacterView['angle'], string> = {
  front: 'front view, facing the camera, neutral expression, full body, plain background',
  three_quarter: 'three-quarter view, turned 45 degrees, neutral expression, full body, plain background',
  profile: 'side profile view, facing left, neutral expression, full body, plain background',
  back: 'back view, facing away, neutral expression, full body, plain background',
  expression: 'close-up portrait, expressive smiling face, detailed eyes, plain background',
};

function styleFragment(style: AnimeStyle | undefined): {
  prompt: string;
  negative?: string;
} {
  if (!style) {
    return { prompt: '' };
  }
  return {
    prompt: style.promptFragment,
    ...(style.negativeFragment !== undefined ? { negative: style.negativeFragment } : {}),
  };
}

class FreeFieldStudio implements FreeFieldApi {
  private readonly catalog: readonly ProviderDescriptor[];
  private readonly providers: ReadonlyMap<string, GenerationProvider>;
  private readonly credentials: CredentialVault;
  private readonly artifacts: ArtifactStore;
  private readonly jobs: FileCollection<Job>;
  private readonly characters: FileCollection<CharacterProfile>;
  private readonly projects: FileCollection<CinemaProject>;
  private readonly campaigns: FileCollection<AdCampaign>;
  private readonly runner: GenerationRunner;
  private readonly controllers = new Map<string, AbortController>();
  private readonly options: FreeFieldOptions;

  constructor(
    options: FreeFieldOptions,
    catalog: readonly ProviderDescriptor[],
    providers: ReadonlyMap<string, GenerationProvider>,
    credentials: CredentialVault,
  ) {
    this.options = options;
    this.catalog = catalog;
    this.providers = providers;
    this.credentials = credentials;
    this.artifacts = new ArtifactStore(options.dataDir);
    this.jobs = new JsonFileCollection<Job>(`${options.dataDir}/jobs`);
    this.characters = new JsonFileCollection<CharacterProfile>(`${options.dataDir}/characters`);
    this.projects = new JsonFileCollection<CinemaProject>(`${options.dataDir}/projects`);
    this.campaigns = new JsonFileCollection<AdCampaign>(`${options.dataDir}/campaigns`);
    this.runner = new GenerationRunner({
      catalog,
      providers,
      hasCredential: (providerId) => this.credentialProviders.has(providerId),
      secretFor: async (providerId) => this.credentials.secret(providerId),
      artifacts: this.artifacts,
      jobs: this.jobs as JsonFileCollection<Job>,
      pollIntervalMs: options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
      maxPollAttempts: options.maxPollAttempts ?? DEFAULT_MAX_POLL_ATTEMPTS,
      downloadTimeoutMs: options.downloadTimeoutMs ?? DEFAULT_DOWNLOAD_TIMEOUT_MS,
      ...(options.fetchImpl !== undefined ? { fetchImpl: options.fetchImpl } : {}),
    });
  }

  private credentialProviders = new Set<string>();

  async refreshCredentialProviders(): Promise<void> {
    const records = await this.credentials.list();
    this.credentialProviders = new Set(records.map((record) => record.provider));
  }

  listProviders(): readonly ProviderDescriptor[] {
    return this.catalog;
  }

  listModels(filter?: ModelFilter): readonly ModelDescriptor[] {
    const models = this.catalog.flatMap((provider) => provider.models);
    if (!filter) {
      return models;
    }
    return models.filter((model) => {
      if (filter.provider !== undefined && model.provider !== filter.provider) {
        return false;
      }
      if (filter.modality !== undefined && model.modality !== filter.modality) {
        return false;
      }
      if (filter.operation !== undefined) {
        if (!model.capabilities.operations.includes(filter.operation as never)) {
          return false;
        }
      }
      if (filter.animeOnly === true && model.animeAffinity !== 'primary') {
        return false;
      }
      return true;
    });
  }

  async describeModel(modelId: string): Promise<Result<ModelDescriptor, FreeFieldError>> {
    const model = this.listModels().find((entry) => entry.id === modelId);
    if (!model) {
      return err({
        code: 'unsupported_capability',
        model: modelId,
        capability: 'describe',
        alternatives: this.listModels()
          .slice(0, 8)
          .map((entry) => entry.id),
        message: 'No model in the catalogue has that id.',
        recovery: {
          remediation: `Run \`freefield models\` to list the catalogue, then use one of the ids shown there.`,
          retry: 'changed_request',
        },
      });
    }
    return ok(model);
  }

  async listCredentials(): Promise<readonly CredentialRecord[]> {
    await this.refreshCredentialProviders();
    return this.credentials.list();
  }

  async setCredential(
    provider: string,
    secret: string,
  ): Promise<Result<CredentialRecord, FreeFieldError>> {
    const known = this.catalog.some((entry) => entry.id === provider);
    if (!known) {
      return err({
        code: 'invalid_request',
        field: 'provider',
        message: `There is no ${provider} provider in the catalogue.`,
        recovery: {
          remediation: `Use one of: ${this.catalog.map((entry) => entry.id).join(', ')}.`,
          retry: 'changed_request',
        },
      });
    }
    const result = await this.credentials.set(provider, secret);
    if (!result.ok) {
      return result;
    }
    await this.refreshCredentialProviders();
    return result;
  }

  async removeCredential(provider: string): Promise<Result<boolean, FreeFieldError>> {
    const result = await this.credentials.remove(provider);
    await this.refreshCredentialProviders();
    return result;
  }

  async validateCredential(
    provider: string,
  ): Promise<Result<CredentialRecord, FreeFieldError>> {
    const adapter = this.providers.get(provider);
    if (!adapter) {
      return err({
        code: 'invalid_request',
        field: 'provider',
        message: `There is no ${provider} provider in the catalogue.`,
        recovery: {
          remediation: `Use one of: ${this.catalog.map((entry) => entry.id).join(', ')}.`,
          retry: 'changed_request',
        },
      });
    }

    const secret = await this.credentials.secret(provider);
    if (!secret) {
      return err({
        code: 'missing_credential',
        provider,
        keyUrl: adapter.descriptor.keyUrl,
        message: `No ${provider} key is stored, so there is nothing to validate.`,
        recovery: {
          remediation: `Create a key at ${adapter.descriptor.keyUrl} and store it with \`freefield keys set ${provider}\`.`,
          retry: 'changed_request',
        },
      });
    }

    if (!adapter.validateKey) {
      const record = await this.credentials.markStatus(provider, 'valid');
      return ok(
        record ?? {
          provider,
          keyHint: '****',
          addedAt: new Date().toISOString(),
          status: 'valid',
        },
      );
    }

    const checked = await adapter.validateKey({
      secret,
      references: [],
      ...(this.options.fetchImpl !== undefined ? { fetchImpl: this.options.fetchImpl } : {}),
    });

    if (!checked.ok) {
      await this.credentials.markStatus(provider, 'invalid', checked.error.message);
      return checked;
    }

    const record = await this.credentials.markStatus(provider, 'valid');
    return ok(
      record ?? {
        provider,
        keyHint: '****',
        addedAt: new Date().toISOString(),
        status: 'valid',
      },
    );
  }

  async generate(input: GenerationRequestInput): Promise<Result<Job, FreeFieldError>> {
    await this.refreshCredentialProviders();

    const request = toGenerationRequest(input);
    const validation = validateRequest(request);
    if (!validation.ok) {
      return validation;
    }

    const outcome = await this.runner.submit(request);
    if (!outcome.ok) {
      return outcome;
    }

    const controller = new AbortController();
    this.controllers.set(outcome.value.job.id, controller);

    const candidates = selectModels(request, {
      catalog: this.catalog,
      hasCredential: (providerId) => this.credentialProviders.has(providerId),
    }).ordered;

    void this.runner
      .run(outcome.value.job, candidates, controller)
      .then((finished) => {
        this.controllers.delete(finished.id);
      })
      .catch(() => {
        this.controllers.delete(outcome.value.job.id);
      });

    return ok(outcome.value.job);
  }

  async getJob(jobId: string): Promise<Result<Job, FreeFieldError>> {
    const job = await this.jobs.get(jobId);
    if (!job) {
      return err({
        code: 'job_not_found',
        jobId,
        message: 'No job with that id is stored.',
        recovery: {
          remediation: 'Run `freefield jobs` to list the jobs this studio has run.',
          retry: 'changed_request',
        },
      });
    }
    return ok(job);
  }

  async listJobs(filter?: JobFilter): Promise<readonly Job[]> {
    const all = await this.jobs.list();
    all.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    let filtered = all;
    if (filter?.state !== undefined) {
      filtered = filtered.filter((job) => job.state === filter.state);
    }
    if (filter?.projectId !== undefined) {
      filtered = filtered.filter((job) => job.projectId === filter.projectId);
    }
    return filter?.limit !== undefined ? filtered.slice(0, filter.limit) : filtered;
  }

  async waitForJob(jobId: string, timeoutMs = 600_000): Promise<Result<Job, FreeFieldError>> {
    const deadline = Date.now() + timeoutMs;
    for (;;) {
      const job = await this.getJob(jobId);
      if (!job.ok) {
        return job;
      }
      if (job.value.state === 'succeeded' || job.value.state === 'failed' || job.value.state === 'cancelled') {
        return job;
      }
      if (Date.now() > deadline) {
        return err({
          code: 'provider_timeout',
          provider: job.value.provider,
          elapsedMs: timeoutMs,
          message: 'The job did not finish before the wait deadline.',
          recovery: {
            remediation:
              'The provider may still be working. Check the job again later with `freefield job get <id>`.',
            retry: 'none',
          },
        });
      }
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }

  async cancelJob(jobId: string): Promise<Result<Job, FreeFieldError>> {
    const job = await this.getJob(jobId);
    if (!job.ok) {
      return job;
    }
    const controller = this.controllers.get(jobId);
    controller?.abort();
    const cancelled: Job = {
      ...job.value,
      state: 'cancelled',
      updatedAt: new Date().toISOString(),
    };
    await this.jobs.put(jobId, cancelled);
    return ok(cancelled);
  }

  async getArtifact(artifactId: string): Promise<Result<Artifact, FreeFieldError>> {
    const artifact = await this.artifacts.get(artifactId);
    if (!artifact) {
      return err({
        code: 'artifact_missing',
        artifactId,
        message: 'That artifact is not in the library.',
        recovery: {
          remediation: 'Run `freefield artifacts` to list what the studio has produced.',
          retry: 'changed_request',
        },
      });
    }
    return ok(artifact);
  }

  async listArtifacts(limit?: number): Promise<readonly Artifact[]> {
    return this.artifacts.list(limit);
  }

  async createCharacter(input: CharacterInput): Promise<Result<CharacterProfile, FreeFieldError>> {
    const name = input.name.trim();
    if (name.length === 0) {
      return err({
        code: 'invalid_request',
        field: 'name',
        message: 'The character needs a name.',
        recovery: {
          remediation: 'Give the character a name so you can tell it apart in the library.',
          retry: 'changed_request',
        },
      });
    }

    const now = new Date().toISOString();
    const character: CharacterProfile = {
      id: createId('chr'),
      name,
      kind: input.kind,
      description: input.description.trim(),
      referenceArtifactIds: input.referenceArtifactIds ?? [],
      ...(input.styleId !== undefined ? { styleId: input.styleId } : {}),
      ...(input.negativeDescriptor !== undefined
        ? { negativeDescriptor: input.negativeDescriptor }
        : {}),
      views: [],
      createdAt: now,
      updatedAt: now,
    };
    await this.characters.put(character.id, character);
    return ok(character);
  }

  async listCharacters(): Promise<readonly CharacterProfile[]> {
    const all = await this.characters.list();
    all.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return all;
  }

  async getCharacter(characterId: string): Promise<Result<CharacterProfile, FreeFieldError>> {
    const character = await this.characters.get(characterId);
    if (!character) {
      return err({
        code: 'artifact_missing',
        artifactId: characterId,
        message: 'No character with that id is stored.',
        recovery: {
          remediation: 'Run `freefield characters` to list the characters this studio knows.',
          retry: 'changed_request',
        },
      });
    }
    return ok(character);
  }

  async updateCharacter(
    characterId: string,
    patch: Partial<CharacterInput>,
  ): Promise<Result<CharacterProfile, FreeFieldError>> {
    const existing = await this.getCharacter(characterId);
    if (!existing.ok) {
      return existing;
    }
    const updated: CharacterProfile = {
      ...existing.value,
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      ...(patch.referenceArtifactIds !== undefined
        ? { referenceArtifactIds: patch.referenceArtifactIds }
        : {}),
      ...(patch.styleId !== undefined ? { styleId: patch.styleId } : {}),
      ...(patch.negativeDescriptor !== undefined
        ? { negativeDescriptor: patch.negativeDescriptor }
        : {}),
      updatedAt: new Date().toISOString(),
    };
    await this.characters.put(characterId, updated);
    return ok(updated);
  }

  async buildCharacterSheet(
    characterId: string,
    styleId: string,
  ): Promise<Result<{ character: CharacterProfile; views: readonly CharacterView[] }, FreeFieldError>> {
    const character = await this.getCharacter(characterId);
    if (!character.ok) {
      return character;
    }
    const style = findStyle(styleId);
    if (!style) {
      return err({
        code: 'invalid_request',
        field: 'styleId',
        message: `There is no ${styleId} style preset.`,
        recovery: {
          remediation: `Run \`freefield styles\` to list the presets, then use one of those ids.`,
          retry: 'changed_request',
        },
      });
    }

    const fragment = styleFragment(style);
    const views: CharacterView[] = [];

    for (const angle of CHARACTER_VIEWS) {
      const references: ReferenceInput[] = character.value.referenceArtifactIds.map(
        (artifactId) => ({
          role: 'character' as const,
          source: { kind: 'artifact' as const, artifactId },
        }),
      );

      const prompt = [
        character.value.description,
        fragment.prompt,
        VIEW_PROMPTS[angle],
      ]
        .filter((part) => part.length > 0)
        .join(', ');

      const generated = await this.generate({
        operation: 'image.generate',
        prompt,
        intent: character.value.kind === 'anime' ? 'anime' : 'general',
        ...(fragment.negative !== undefined ? { negativePrompt: fragment.negative } : {}),
        ...(character.value.negativeDescriptor !== undefined
          ? { negativePrompt: character.value.negativeDescriptor }
          : {}),
        references,
        style: style.id,
        label: `${character.value.name} ${angle}`,
        ...(style.preferredModelIds.length > 0
          ? { fallback: [style.preferredModelIds[0]] }
          : {}),
      });

      if (!generated.ok) {
        return generated;
      }

      const finished = await this.waitForJob(generated.value.id);
      if (!finished.ok) {
        return finished;
      }
      if (finished.value.state !== 'succeeded' || finished.value.artifacts.length === 0) {
        return err({
          code: 'internal',
          message: `The ${angle} view failed: ${finished.value.error?.message ?? 'no artifact produced'}`,
          recovery: {
            remediation: 'Adjust the character description or the style preset, then build the sheet again.',
            retry: 'changed_request',
          },
        });
      }

      views.push({ angle, artifactId: finished.value.artifacts[0].id });
    }

    const updated: CharacterProfile = {
      ...character.value,
      styleId,
      views,
      referenceArtifactIds: [
        ...character.value.referenceArtifactIds,
        ...views.map((view) => view.artifactId),
      ],
      updatedAt: new Date().toISOString(),
    };
    await this.characters.put(updated.id, updated);
    return ok({ character: updated, views });
  }

  async createProject(input: ProjectInput): Promise<Result<CinemaProject, FreeFieldError>> {
    if (input.shots.length === 0) {
      return err({
        code: 'invalid_request',
        field: 'shots',
        message: 'A project needs at least one shot.',
        recovery: {
          remediation: 'Add a shot with a prompt, then create the project again.',
          retry: 'changed_request',
        },
      });
    }

    const now = new Date().toISOString();
    const shots: CinemaShot[] = input.shots.map((shot, index) => ({
      id: createId('shot'),
      index,
      prompt: shot.prompt,
      camera: (shot.camera ?? {}) as CameraDirection,
      durationSeconds: shot.durationSeconds ?? 5,
      aspectRatio: (input.aspectRatio ?? '16:9') as CinemaShot['aspectRatio'],
      referenceRoles: (shot.referenceRoles ?? []) as CinemaShot['referenceRoles'],
      jobIds: [],
      state: 'planned',
      ...(shot.notes !== undefined ? { notes: shot.notes } : {}),
    }));

    const project: CinemaProject = {
      id: createId('prj'),
      title: input.title.trim().length > 0 ? input.title.trim() : 'Untitled project',
      shots,
      aspectRatio: (input.aspectRatio ?? '16:9') as CinemaProject['aspectRatio'],
      resolution: (input.resolution ?? '1080p') as CinemaProject['resolution'],
      ...(input.characterId !== undefined ? { characterId: input.characterId } : {}),
      ...(input.styleId !== undefined ? { styleId: input.styleId } : {}),
      ...(input.modelId !== undefined ? { modelId: input.modelId } : {}),
      createdAt: now,
      updatedAt: now,
    };

    await this.projects.put(project.id, project);
    return ok(project);
  }

  async listProjects(): Promise<readonly CinemaProject[]> {
    const all = await this.projects.list();
    all.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return all;
  }

  async getProject(projectId: string): Promise<Result<CinemaProject, FreeFieldError>> {
    const project = await this.projects.get(projectId);
    if (!project) {
      return err({
        code: 'artifact_missing',
        artifactId: projectId,
        message: 'No project with that id is stored.',
        recovery: {
          remediation: 'Run `freefield projects` to list the projects this studio knows.',
          retry: 'changed_request',
        },
      });
    }
    return ok(project);
  }

  async renderProject(projectId: string): Promise<Result<CinemaProject, FreeFieldError>> {
    const project = await this.getProject(projectId);
    if (!project.ok) {
      return project;
    }

    const style = project.value.styleId ? findStyle(project.value.styleId) : undefined;
    const fragment = styleFragment(style);
    const character = project.value.characterId
      ? await this.getCharacter(project.value.characterId)
      : undefined;

    const shots: CinemaShot[] = [];

    for (const shot of project.value.shots) {
      const characterReferences: ReferenceInput[] =
        character?.ok && character.value !== undefined
          ? character.value.referenceArtifactIds.map((artifactId) => ({
              role: 'character' as const,
              source: { kind: 'artifact' as const, artifactId },
            }))
          : [];

      const prompt = [shot.prompt, fragment.prompt].filter((part) => part.length > 0).join(', ');

      const keyframe = await this.generate({
        operation: 'image.generate',
        prompt,
        intent: style ? 'anime' : 'general',
        aspectRatio: shot.aspectRatio,
        references: characterReferences,
        style: style?.id,
        label: `${project.value.title} shot ${shot.index + 1} keyframe`,
        ...(project.value.modelId !== undefined ? { modelId: project.value.modelId } : {}),
      });

      if (!keyframe.ok) {
        return keyframe;
      }
      const keyframeJob = await this.waitForJob(keyframe.value.id);
      if (!keyframeJob.ok) {
        return keyframeJob;
      }
      if (keyframeJob.value.state !== 'succeeded' || keyframeJob.value.artifacts.length === 0) {
        return err({
          code: 'internal',
          message: `Shot ${shot.index + 1} keyframe failed: ${
            keyframeJob.value.error?.message ?? 'no artifact produced'
          }`,
          recovery: {
            remediation: 'Adjust the shot prompt or the model, then render the project again.',
            retry: 'changed_request',
          },
        });
      }

      const keyframeArtifactId = keyframeJob.value.artifacts[0].id;

      const clip = await this.generate({
        operation: 'video.image_to_video',
        prompt: shot.prompt,
        intent: style ? 'anime' : 'general',
        durationSeconds: shot.durationSeconds,
        aspectRatio: shot.aspectRatio,
        resolution: project.value.resolution,
        camera: shot.camera,
        references: [
          {
            role: 'first_frame',
            source: { kind: 'artifact', artifactId: keyframeArtifactId },
          },
        ],
        label: `${project.value.title} shot ${shot.index + 1}`,
        ...(project.value.modelId !== undefined ? { modelId: project.value.modelId } : {}),
      });

      if (!clip.ok) {
        return clip;
      }
      const clipJob = await this.waitForJob(clip.value.id);
      if (!clipJob.ok) {
        return clipJob;
      }
      if (clipJob.value.state !== 'succeeded' || clipJob.value.artifacts.length === 0) {
        return err({
          code: 'internal',
          message: `Shot ${shot.index + 1} clip failed: ${
            clipJob.value.error?.message ?? 'no artifact produced'
          }`,
          recovery: {
            remediation: 'Adjust the shot prompt or the model, then render the project again.',
            retry: 'changed_request',
          },
        });
      }

      shots.push({
        ...shot,
        keyframeArtifactId,
        clipArtifactId: clipJob.value.artifacts[0].id,
        jobIds: [keyframe.value.id, clip.value.id],
        state: 'rendered',
      });
    }

    const rendered: CinemaProject = {
      ...project.value,
      shots,
      updatedAt: new Date().toISOString(),
    };
    await this.projects.put(rendered.id, rendered);
    return ok(rendered);
  }

  async assembleProject(projectId: string): Promise<Result<Artifact, FreeFieldError>> {
    const project = await this.getProject(projectId);
    if (!project.ok) {
      return project;
    }

    const files: string[] = [];
    for (const shot of project.value.shots) {
      if (!shot.clipArtifactId) {
        continue;
      }
      const artifact = await this.artifacts.get(shot.clipArtifactId);
      if (artifact) {
        files.push(artifact.uri);
      }
    }

    const output = `${this.options.dataDir}/projects/${project.value.id}.mp4`;
    const stitched = await concatVideos(files, output);
    if (!stitched.ok) {
      return stitched;
    }

    const bytes = new Uint8Array(await readFile(stitched.value));
    const artifact: Artifact = {
      id: createId('art'),
      kind: 'video',
      uri: '',
      mimeType: 'video/mp4',
      durationSeconds: project.value.shots.reduce(
        (total, shot) => total + shot.durationSeconds,
        0,
      ),
      provenance: {
        provider: 'freefield/composer',
        model: 'local-ffmpeg',
        operation: 'video.generate',
        prompt: project.value.title,
        parameters: { shots: project.value.shots.length },
        evidence: [],
        createdAt: new Date().toISOString(),
      },
      createdAt: new Date().toISOString(),
      label: `${project.value.title} (assembled)`,
    };
    const stored = await this.artifacts.write(artifact, bytes);
    return ok(stored.artifact);
  }

  async createAdCampaign(input: AdCampaignInput): Promise<Result<AdCampaign, FreeFieldError>> {
    if (input.variants.length === 0) {
      return err({
        code: 'invalid_request',
        field: 'variants',
        message: 'A campaign needs at least one variant.',
        recovery: {
          remediation:
            'Add at least one variant with a hook line, for example "the drop that changed my routine".',
          retry: 'changed_request',
        },
      });
    }

    const description = input.productDescription.trim();
    if (description.length === 0) {
      return err({
        code: 'invalid_request',
        field: 'productDescription',
        message: 'The campaign needs a product description.',
        recovery: {
          remediation:
            'Describe the product in a sentence. The model has no other way to know what it is selling.',
          retry: 'changed_request',
        },
      });
    }

    const now = new Date().toISOString();
    const campaign: AdCampaign = {
      id: createId('ad'),
      name: input.name.trim().length > 0 ? input.name.trim() : 'Untitled campaign',
      productDescription: description,
      references: input.references,
      variants: input.variants.map((variant) => ({
        id: createId('var'),
        hook: variant.hook,
        ...(variant.angle !== undefined ? { angle: variant.angle } : {}),
        ...(variant.durationSeconds !== undefined
          ? { durationSeconds: variant.durationSeconds }
          : {}),
        jobIds: [],
        state: 'planned',
      })),
      aspectRatio: (input.aspectRatio ?? '9:16') as AdCampaign['aspectRatio'],
      operation: input.operation ?? 'video.image_to_video',
      ...(input.modelId !== undefined ? { modelId: input.modelId } : {}),
      ...(input.styleId !== undefined ? { styleId: input.styleId } : {}),
      createdAt: now,
      updatedAt: now,
    };

    await this.campaigns.put(campaign.id, campaign);
    return ok(campaign);
  }

  async listAdCampaigns(): Promise<readonly AdCampaign[]> {
    const all = await this.campaigns.list();
    all.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return all;
  }

  async getAdCampaign(campaignId: string): Promise<Result<AdCampaign, FreeFieldError>> {
    const campaign = await this.campaigns.get(campaignId);
    if (!campaign) {
      return err({
        code: 'artifact_missing',
        artifactId: campaignId,
        message: 'No campaign with that id is stored.',
        recovery: {
          remediation: 'Run `freefield ads` to list the campaigns this studio knows.',
          retry: 'changed_request',
        },
      });
    }
    return ok(campaign);
  }

  async renderAdCampaign(campaignId: string): Promise<Result<AdCampaign, FreeFieldError>> {
    const campaign = await this.getAdCampaign(campaignId);
    if (!campaign.ok) {
      return campaign;
    }

    const style = campaign.value.styleId ? findStyle(campaign.value.styleId) : undefined;
    const fragment = styleFragment(style);
    const variants: AdVariant[] = [];

    for (const variant of campaign.value.variants) {
      const references: ReferenceInput[] = [
        ...campaign.value.references.map((reference) => ({
          role: 'product' as const,
          source: reference.source,
        })),
      ];

      const prompt = [
        campaign.value.productDescription,
        variant.angle !== undefined ? `${variant.angle} angle` : '',
        variant.hook,
        fragment.prompt,
      ]
        .filter((part) => part.length > 0)
        .join(', ');

      const shot = await this.generate({
        operation: 'image.generate',
        prompt,
        intent: style ? 'anime' : 'general',
        aspectRatio: campaign.value.aspectRatio,
        references,
        ...(style !== undefined ? { style: style.id } : {}),
        label: `${campaign.value.name} - ${variant.hook}`,
        ...(campaign.value.modelId !== undefined ? { modelId: campaign.value.modelId } : {}),
      });

      if (!shot.ok) {
        return shot;
      }
      const shotJob = await this.waitForJob(shot.value.id);
      if (!shotJob.ok) {
        return shotJob;
      }
      if (shotJob.value.state !== 'succeeded' || shotJob.value.artifacts.length === 0) {
        return err({
          code: 'internal',
          message: `The variant "${variant.hook}" failed: ${
            shotJob.value.error?.message ?? 'no artifact produced'
          }`,
          recovery: {
            remediation:
              'Adjust the hook or the product description and render the campaign again.',
            retry: 'changed_request',
          },
        });
      }

      const shotArtifactId = shotJob.value.artifacts[0].id;
      const jobIds = [shot.value.id];

      if (campaign.value.operation === 'image.generate') {
        variants.push({
          ...variant,
          jobIds,
          artifactId: shotArtifactId,
          state: 'rendered',
        });
        continue;
      }

      const clip = await this.generate({
        operation: 'video.image_to_video',
        prompt: variant.hook,
        intent: style ? 'anime' : 'general',
        durationSeconds: variant.durationSeconds ?? 5,
        aspectRatio: campaign.value.aspectRatio,
        references: [
          {
            role: 'first_frame',
            source: { kind: 'artifact', artifactId: shotArtifactId },
          },
        ],
        label: `${campaign.value.name} - ${variant.hook}`,
        ...(campaign.value.modelId !== undefined ? { modelId: campaign.value.modelId } : {}),
      });

      if (!clip.ok) {
        return clip;
      }
      const clipJob = await this.waitForJob(clip.value.id);
      if (!clipJob.ok) {
        return clipJob;
      }
      if (clipJob.value.state !== 'succeeded' || clipJob.value.artifacts.length === 0) {
        return err({
          code: 'internal',
          message: `The variant "${variant.hook}" failed: ${
            clipJob.value.error?.message ?? 'no artifact produced'
          }`,
          recovery: {
            remediation:
              'Adjust the hook or the product description and render the campaign again.',
            retry: 'changed_request',
          },
        });
      }

      jobIds.push(clip.value.id);
      variants.push({
        ...variant,
        jobIds,
        artifactId: clipJob.value.artifacts[0].id,
        state: 'rendered',
      });
    }

    const rendered: AdCampaign = {
      ...campaign.value,
      variants,
      updatedAt: new Date().toISOString(),
    };
    await this.campaigns.put(rendered.id, rendered);
    return ok(rendered);
  }

  listStyles(): readonly AnimeStyle[] {
    return ANIME_STYLES;
  }

  async getStyle(styleId: string): Promise<Result<AnimeStyle, FreeFieldError>> {
    const style = findStyle(styleId);
    if (!style) {
      return err({
        code: 'invalid_request',
        field: 'styleId',
        message: `There is no ${styleId} style preset.`,
        recovery: {
          remediation: `Run \`freefield styles\` to list the presets, then use one of those ids.`,
          retry: 'changed_request',
        },
      });
    }
    return ok(style);
  }

  async stats(): Promise<GenerationStats> {
    const jobs = await this.jobs.list();
    const byProvider: Record<string, number> = {};
    let costUsd = 0;
    for (const job of jobs) {
      byProvider[job.provider] = (byProvider[job.provider] ?? 0) + 1;
      costUsd += job.costUsd ?? 0;
    }
    return {
      jobs: jobs.length,
      succeeded: jobs.filter((job) => job.state === 'succeeded').length,
      failed: jobs.filter((job) => job.state === 'failed').length,
      costUsd,
      byProvider,
    };
  }
}

function validateRequest(
  request: GenerationRequest,
): Result<GenerationRequest, FreeFieldError> {
  const prompt = request.prompt.trim();
  if (prompt.length === 0) {
    return err({
      code: 'invalid_request',
      field: 'prompt',
      message: 'The prompt is empty.',
      recovery: {
        remediation:
          'Describe the shot in a sentence. For example: "a lone swordsman on a rain-soaked rooftop at night".',
        retry: 'changed_request',
      },
    });
  }
  if (prompt.length > 8000) {
    return err({
      code: 'invalid_request',
      field: 'prompt',
      message: `The prompt is ${prompt.length} characters, over the 8000 character limit.`,
      recovery: {
        remediation: 'Shorten the prompt and send it again.',
        retry: 'changed_request',
      },
    });
  }
  return ok(request);
}

function buildProviders(): ReadonlyMap<string, GenerationProvider> {
  const adapters: GenerationProvider[] = [
    falProvider,
    replicateProvider,
    openaiProvider,
    googleProvider,
    mockProvider,
  ];
  return new Map(adapters.map((adapter) => [adapter.descriptor.id, adapter]));
}

export async function createFreeField(
  options: FreeFieldOptions,
): Promise<FreeFieldApi> {
  await ensureDir(options.dataDir);
  const secrets = await createSecretStore(options.dataDir);
  const credentials = new CredentialVault(options.dataDir, secrets);
  const catalog = options.catalog ?? BUILT_IN_PROVIDERS;
  const studio = new FreeFieldStudio(options, catalog, buildProviders(), credentials);
  await studio.refreshCredentialProviders();
  return studio;
}
