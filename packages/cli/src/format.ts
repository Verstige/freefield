import type {
  AdCampaign,
  AnimeStyle,
  Artifact,
  CharacterProfile,
  CinemaProject,
  CinemaShot,
  CredentialRecord,
  FreeFieldError,
  Job,
  ModelDescriptor,
  ProviderDescriptor,
} from '@freefield/core';

export function print(text: string): void {
  process.stdout.write(text.endsWith('\n') ? text : `${text}\n`);
}

export function printJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

export function columnWidth(
  header: string,
  rows: readonly (readonly string[])[],
  index: number,
): number {
  let width = header.length;
  for (const row of rows) {
    const cell = row[index] ?? '';
    if (cell.length > width) {
      width = cell.length;
    }
  }
  return width;
}

export function table(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
): string {
  const widths = headers.map((header, index) => columnWidth(header, rows, index));
  const lines: string[] = [
    headers.map((header, index) => header.padEnd(widths[index])).join('  ').trimEnd(),
  ];
  for (const row of rows) {
    lines.push(
      row.map((cell, index) => cell.padEnd(widths[index])).join('  ').trimEnd(),
    );
  }
  return lines.join('\n');
}

export function empty(message: string): string {
  return message;
}

export function bytes(value: number | undefined): string {
  if (value === undefined) {
    return '-';
  }
  if (value < 1024) {
    return `${value} B`;
  }
  if (value < 1024 * 1024) {
    return `${(value / 1024).toFixed(1)} KB`;
  }
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}

export function usd(value: number | undefined): string {
  if (value === undefined) {
    return '-';
  }
  if (value === 0) {
    return '$0';
  }
  if (value < 0.01) {
    return `$${value.toFixed(4)}`;
  }
  return `$${value.toFixed(2)}`;
}

export function modelPrice(model: ModelDescriptor): string {
  if (model.costPerImageUsd !== undefined) {
    return `${usd(model.costPerImageUsd)}/img`;
  }
  if (model.costPerSecondUsd !== undefined) {
    return `${usd(model.costPerSecondUsd)}/s`;
  }
  return '-';
}

export function formatModels(models: readonly ModelDescriptor[]): string {
  if (models.length === 0) {
    return empty('No models match that filter.');
  }
  return table(
    ['MODEL', 'PROVIDER', 'TYPE', 'ANIME', 'OPS', 'PRICE'],
    models.map((model) => [
      model.id,
      model.provider,
      model.modality,
      model.animeAffinity,
      String(model.capabilities.operations.length),
      modelPrice(model),
    ]),
  );
}

export function formatProviders(
  providers: readonly ProviderDescriptor[],
  storedProviders: ReadonlySet<string>,
): string {
  if (providers.length === 0) {
    return empty('No provider adapters are registered.');
  }
  return table(
    ['ID', 'LABEL', 'KEY', 'MODELS', 'KEY URL'],
    providers.map((provider) => [
      provider.id,
      provider.label,
      provider.requiresKey ? (storedProviders.has(provider.id) ? 'stored' : 'none') : 'not needed',
      String(provider.models.length),
      provider.keyUrl.length > 0 ? provider.keyUrl : '-',
    ]),
  );
}

export function formatCredentials(records: readonly CredentialRecord[]): string {
  if (records.length === 0) {
    return empty('No provider keys are stored.');
  }
  return table(
    ['PROVIDER', 'HINT', 'STATUS', 'ADDED', 'LAST CHECKED'],
    records.map((record) => [
      record.provider,
      record.keyHint,
      record.status,
      record.addedAt,
      record.lastValidatedAt ?? '-',
    ]),
  );
}

export function formatJobs(jobs: readonly Job[]): string {
  if (jobs.length === 0) {
    return empty('No jobs yet.');
  }
  return table(
    ['JOB', 'STATE', 'OPERATION', 'MODEL', 'FILES', 'CREATED'],
    jobs.map((job) => [
      job.id,
      job.state,
      job.operation,
      job.model,
      String(job.artifacts.length),
      job.createdAt,
    ]),
  );
}

export function formatJob(job: Job, artifacts: readonly Artifact[] = []): string {
  const lines = [
    `job        ${job.id}`,
    `state      ${job.state}`,
    `operation  ${job.operation}`,
    `provider   ${job.provider}`,
    `model      ${job.model}`,
    `created    ${job.createdAt}`,
    `updated    ${job.updatedAt}`,
  ];
  if (job.label !== undefined) {
    lines.push(`label      ${job.label}`);
  }
  if (job.projectId !== undefined) {
    lines.push(`project    ${job.projectId}`);
  }
  if (job.costUsd !== undefined) {
    lines.push(`cost       ${usd(job.costUsd)}`);
  }
  if (job.progress !== undefined) {
    lines.push(`progress   ${Math.round(job.progress * 100)}%`);
  }
  lines.push(`attempts   ${job.attempts.length}`);
  for (const attempt of job.attempts) {
    lines.push(
      `  #${attempt.attempt} ${attempt.provider}/${attempt.model} ${attempt.outcome}`,
    );
  }
  if (job.error !== undefined) {
    lines.push(`error      [${job.error.code}] ${job.error.message}`);
    lines.push(`next       ${job.error.recovery.remediation}`);
  }
  lines.push(`artifacts  ${artifacts.length}`);
  for (const artifact of artifacts) {
    lines.push(`  ${artifact.id}  ${artifact.kind}  ${bytes(artifact.bytes)}  ${artifact.uri}`);
  }
  return lines.join('\n');
}

export function formatArtifacts(artifacts: readonly Artifact[]): string {
  if (artifacts.length === 0) {
    return empty('No artifacts yet.');
  }
  return table(
    ['ARTIFACT', 'KIND', 'SIZE', 'CREATED', 'PATH'],
    artifacts.map((artifact) => [
      artifact.id,
      artifact.kind,
      bytes(artifact.bytes),
      artifact.createdAt,
      artifact.uri,
    ]),
  );
}

export function formatCharacters(characters: readonly CharacterProfile[]): string {
  if (characters.length === 0) {
    return empty('No characters yet.');
  }
  return table(
    ['ID', 'NAME', 'KIND', 'STYLE', 'VIEWS', 'REFS'],
    characters.map((character) => [
      character.id,
      character.name,
      character.kind,
      character.styleId ?? '-',
      String(character.views.length),
      String(character.referenceArtifactIds.length),
    ]),
  );
}

export function formatProjects(projects: readonly CinemaProject[]): string {
  if (projects.length === 0) {
    return empty('No projects yet.');
  }
  return table(
    ['ID', 'TITLE', 'SHOTS', 'RENDERED', 'RATIO', 'RESOLUTION'],
    projects.map((project) => [
      project.id,
      project.title,
      String(project.shots.length),
      String(project.shots.filter((shot) => shot.state === 'rendered').length),
      project.aspectRatio,
      project.resolution,
    ]),
  );
}

export function formatProject(project: CinemaProject): string {
  const lines = [
    `project    ${project.id}`,
    `title      ${project.title}`,
    `ratio      ${project.aspectRatio}`,
    `resolution ${project.resolution}`,
  ];
  if (project.characterId !== undefined) {
    lines.push(`character  ${project.characterId}`);
  }
  if (project.styleId !== undefined) {
    lines.push(`style      ${project.styleId}`);
  }
  if (project.modelId !== undefined) {
    lines.push(`model      ${project.modelId}`);
  }
  lines.push(`shots      ${project.shots.length}`);
  for (const shot of project.shots) {
    lines.push(`  ${shotLine(shot)}`);
  }
  return lines.join('\n');
}

function shotLine(shot: CinemaShot): string {
  const keyframe =
    shot.keyframeArtifactId === undefined ? '' : ` keyframe=${shot.keyframeArtifactId}`;
  const clip = shot.clipArtifactId === undefined ? '' : ` clip=${shot.clipArtifactId}`;
  return `${shot.index + 1}. [${shot.state}] ${shot.prompt}${keyframe}${clip}`;
}

export function formatStyles(styles: readonly AnimeStyle[]): string {
  if (styles.length === 0) {
    return empty('No style presets.');
  }
  return table(
    ['ID', 'LABEL', 'PALETTE', 'MODELS'],
    styles.map((style) => [
      style.id,
      style.label,
      (style.palette ?? []).join(' ') || '-',
      style.preferredModelIds.join(' ') || '-',
    ]),
  );
}

export function formatStats(
  summary: {
    jobs: number;
    succeeded: number;
    failed: number;
    costUsd: number;
  },
  providers: readonly {
    provider: string;
    jobs: number;
    succeeded: number;
    failed: number;
    costUsd: number;
  }[],
): string {
  const rate = summary.jobs === 0 ? 0 : (summary.succeeded / summary.jobs) * 100;
  const lines = [
    `jobs       ${summary.jobs}`,
    `succeeded  ${summary.succeeded}`,
    `failed     ${summary.failed}`,
    `success    ${rate.toFixed(1)}%`,
    `spend      ${usd(summary.costUsd)}`,
  ];
  if (providers.length > 0) {
    lines.push('by provider');
    lines.push(
      table(
        ['PROVIDER', 'JOBS', 'OK', 'FAILED', 'SPEND'],
        providers.map((provider) => [
          provider.provider,
          String(provider.jobs),
          String(provider.succeeded),
          String(provider.failed),
          usd(provider.costUsd),
        ]),
      ),
    );
  }
  return lines.join('\n');
}

export function formatAdCampaigns(campaigns: readonly AdCampaign[]): string {
  if (campaigns.length === 0) {
    return empty('No ad campaigns yet.');
  }
  return table(
    ['ID', 'NAME', 'MODE', 'VARIANTS', 'RENDERED', 'CREATED'],
    campaigns.map((campaign) => [
      campaign.id,
      campaign.name,
      campaign.operation === 'image.generate' ? 'image' : 'video',
      String(campaign.variants.length),
      String(campaign.variants.filter((variant) => variant.state === 'rendered').length),
      campaign.createdAt,
    ]),
  );
}

export function formatAdCampaign(
  campaign: AdCampaign,
  artifacts: readonly Artifact[] = [],
): string {
  const lines = [
    `campaign  ${campaign.id}`,
    `name      ${campaign.name}`,
    `product   ${campaign.productDescription}`,
    `mode      ${campaign.operation === 'image.generate' ? 'image' : 'video'}`,
    `ratio     ${campaign.aspectRatio}`,
  ];
  if (campaign.modelId !== undefined) {
    lines.push(`model     ${campaign.modelId}`);
  }
  if (campaign.styleId !== undefined) {
    lines.push(`style     ${campaign.styleId}`);
  }
  lines.push(`variants  ${campaign.variants.length}`);
  for (const variant of campaign.variants) {
    const artifact = artifacts.find((entry) => entry.id === variant.artifactId);
    const angle = variant.angle === undefined ? '' : ` (${variant.angle})`;
    const path = artifact === undefined ? '' : ` -> ${artifact.uri}`;
    lines.push(`  ${variant.id} [${variant.state}] ${variant.hook}${angle}${path}`);
  }
  return lines.join('\n');
}

export function formatError(error: FreeFieldError): string {
  return [
    `error [${error.code}]: ${error.message}`,
    `next: ${error.recovery.remediation} (retry: ${error.recovery.retry})`,
  ].join('\n');
}
