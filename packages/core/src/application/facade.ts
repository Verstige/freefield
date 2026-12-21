import type {
  AdCampaign,
  AnimeStyle,
  Artifact,
  CharacterProfile,
  CharacterView,
  CinemaProject,
  CinemaShot,
  CredentialRecord,
  FreeFieldError,
  GenerationRequestInput,
  Job,
  ModelDescriptor,
  ProviderDescriptor,
  ReferenceInput,
  Result,
} from '../domain/index.js';

export interface ModelFilter {
  readonly operation?: string;
  readonly provider?: string;
  readonly animeOnly?: boolean;
  readonly modality?: 'image' | 'video';
}

export interface JobFilter {
  readonly state?: string;
  readonly projectId?: string;
  readonly limit?: number;
}

export interface CharacterInput {
  readonly name: string;
  readonly kind: 'human' | 'anime' | 'product' | 'creature';
  readonly description: string;
  readonly referenceArtifactIds?: readonly string[];
  readonly styleId?: string;
  readonly negativeDescriptor?: string;
}

export interface ShotInput {
  readonly prompt: string;
  readonly camera?: Partial<CinemaShot['camera']>;
  readonly durationSeconds?: number;
  readonly referenceRoles?: readonly string[];
  readonly notes?: string;
}

export interface ProjectInput {
  readonly title: string;
  readonly shots: readonly ShotInput[];
  readonly aspectRatio?: string;
  readonly resolution?: string;
  readonly characterId?: string;
  readonly styleId?: string;
  readonly modelId?: string;
}

export interface AdVariantInput {
  readonly hook: string;
  readonly angle?: string;
  readonly durationSeconds?: number;
}

export interface AdCampaignInput {
  readonly name: string;
  readonly productDescription: string;
  readonly references: readonly ReferenceInput[];
  readonly variants: readonly AdVariantInput[];
  readonly operation?: 'image.generate' | 'video.image_to_video';
  readonly aspectRatio?: string;
  readonly modelId?: string;
  readonly styleId?: string;
}

export interface GenerationStats {
  readonly jobs: number;
  readonly succeeded: number;
  readonly failed: number;
  readonly costUsd: number;
  readonly byProvider: Readonly<Record<string, number>>;
}

export interface FreeFieldOptions {
  /** Where jobs, artifacts, characters and projects are written. */
  readonly dataDir: string;
  /** Replaces the built-in provider catalogue when supplied. */
  readonly catalog?: readonly ProviderDescriptor[];
  /** Poll cadence while a provider job is in flight. */
  readonly pollIntervalMs?: number;
  /** Hard ceiling on poll attempts before a job is failed as timed out. */
  readonly maxPollAttempts?: number;
  /** Per-request timeout for artifact downloads. */
  readonly downloadTimeoutMs?: number;
  /** Injected for tests. */
  readonly fetchImpl?: typeof fetch;
}

/**
 * The single surface every adapter binds to.
 *
 * The MCP server, the CLI and the web studio all call exactly these methods.
 * Nothing below this line is provider-aware, and nothing above it is.
 *
 * Every method is asynchronous because every method touches the filesystem or
 * the network. A synchronous wrapper would only hide that behind a promise.
 */
export interface FreeFieldApi {
  listProviders(): readonly ProviderDescriptor[];
  listModels(filter?: ModelFilter): readonly ModelDescriptor[];
  describeModel(modelId: string): Promise<Result<ModelDescriptor, FreeFieldError>>;

  listCredentials(): Promise<readonly CredentialRecord[]>;
  setCredential(provider: string, secret: string): Promise<Result<CredentialRecord, FreeFieldError>>;
  removeCredential(provider: string): Promise<Result<boolean, FreeFieldError>>;
  validateCredential(provider: string): Promise<Result<CredentialRecord, FreeFieldError>>;

  generate(input: GenerationRequestInput): Promise<Result<Job, FreeFieldError>>;
  getJob(jobId: string): Promise<Result<Job, FreeFieldError>>;
  listJobs(filter?: JobFilter): Promise<readonly Job[]>;
  waitForJob(jobId: string, timeoutMs?: number): Promise<Result<Job, FreeFieldError>>;
  cancelJob(jobId: string): Promise<Result<Job, FreeFieldError>>;

  getArtifact(artifactId: string): Promise<Result<Artifact, FreeFieldError>>;
  listArtifacts(limit?: number): Promise<readonly Artifact[]>;

  createCharacter(input: CharacterInput): Promise<Result<CharacterProfile, FreeFieldError>>;
  listCharacters(): Promise<readonly CharacterProfile[]>;
  getCharacter(characterId: string): Promise<Result<CharacterProfile, FreeFieldError>>;
  updateCharacter(
    characterId: string,
    patch: Partial<CharacterInput>,
  ): Promise<Result<CharacterProfile, FreeFieldError>>;
  buildCharacterSheet(
    characterId: string,
    styleId: string,
  ): Promise<Result<{ character: CharacterProfile; views: readonly CharacterView[] }, FreeFieldError>>;

  createProject(input: ProjectInput): Promise<Result<CinemaProject, FreeFieldError>>;
  listProjects(): Promise<readonly CinemaProject[]>;
  getProject(projectId: string): Promise<Result<CinemaProject, FreeFieldError>>;
  renderProject(projectId: string): Promise<Result<CinemaProject, FreeFieldError>>;
  assembleProject(projectId: string): Promise<Result<Artifact, FreeFieldError>>;

  listStyles(): readonly AnimeStyle[];
  getStyle(styleId: string): Promise<Result<AnimeStyle, FreeFieldError>>;

  createAdCampaign(input: AdCampaignInput): Promise<Result<AdCampaign, FreeFieldError>>;
  listAdCampaigns(): Promise<readonly AdCampaign[]>;
  getAdCampaign(campaignId: string): Promise<Result<AdCampaign, FreeFieldError>>;
  renderAdCampaign(campaignId: string): Promise<Result<AdCampaign, FreeFieldError>>;

  stats(): Promise<GenerationStats>;
}
