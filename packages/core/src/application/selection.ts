import type {
  FreeFieldError,
  GenerationRequest,
  ModelDescriptor,
  ProviderDescriptor,
} from '../domain/index.js';

export interface SelectionContext {
  readonly catalog: readonly ProviderDescriptor[];
  readonly hasCredential: (providerId: string) => boolean;
}

export interface CandidateReport {
  readonly modelId: string;
  readonly label: string;
  readonly provider: string;
  readonly eligible: boolean;
  readonly reasons: readonly string[];
}

export interface SelectionOutcome {
  readonly ordered: readonly ModelDescriptor[];
  readonly reports: readonly CandidateReport[];
  /** Present when the caller named a model explicitly. */
  readonly explicit?: {
    readonly modelId: string;
    readonly known: boolean;
    readonly eligible: boolean;
    readonly reasons: readonly string[];
  };
}

function reasonsFor(
  model: ModelDescriptor,
  request: GenerationRequest,
  context: SelectionContext,
): string[] {
  const reasons: string[] = [];
  const capabilities = model.capabilities;

  if (!capabilities.operations.includes(request.operation)) {
    reasons.push(`does not support ${request.operation}`);
  }

  const provider = context.catalog.find((entry) => entry.id === model.provider);
  if (provider?.requiresKey && !context.hasCredential(model.provider)) {
    reasons.push(`no ${model.provider} key is stored`);
  }

  const imageReferences = request.references.filter((reference) => reference.role !== 'audio');
  if (imageReferences.length > capabilities.references.max) {
    reasons.push(
      `accepts at most ${capabilities.references.max} reference images, ${imageReferences.length} given`,
    );
  } else {
    const unsupported = imageReferences.filter(
      (reference) => !capabilities.references.roles.includes(reference.role),
    );
    if (unsupported.length > 0) {
      const roles = [...new Set(unsupported.map((reference) => reference.role))].join(', ');
      reasons.push(`does not accept a reference with role ${roles}`);
    }
  }

  if (
    request.durationSeconds !== undefined &&
    capabilities.durations.length > 0 &&
    !capabilities.durations.includes(request.durationSeconds)
  ) {
    reasons.push(
      `supports ${capabilities.durations.join('s, ')}s clips, ${request.durationSeconds}s requested`,
    );
  }

  if (
    request.aspectRatio !== undefined &&
    capabilities.aspectRatios.length > 0 &&
    !capabilities.aspectRatios.includes(request.aspectRatio)
  ) {
    reasons.push(`does not support the ${request.aspectRatio} frame`);
  }

  if (
    request.resolution !== undefined &&
    capabilities.resolutions.length > 0 &&
    !capabilities.resolutions.includes(request.resolution)
  ) {
    reasons.push(`does not support the ${request.resolution} resolution`);
  }

  if (request.negativePrompt !== undefined && !capabilities.supportsNegativePrompt) {
    reasons.push('does not accept a negative prompt');
  }

  return reasons;
}

function score(model: ModelDescriptor, request: GenerationRequest): number {
  let value = 0;
  if (request.intent === 'anime') {
    if (model.animeAffinity === 'primary') {
      value += 400;
    } else if (model.animeAffinity === 'secondary') {
      value += 80;
    }
  }
  if (request.negativePrompt !== undefined && model.capabilities.supportsNegativePrompt) {
    value += 30;
  }
  if (request.camera !== undefined && model.capabilities.supportsCameraControl) {
    value += 20;
  }
  const cost = model.costPerSecondUsd ?? model.costPerImageUsd;
  if (cost === undefined) {
    value += 4;
  } else if (cost <= 0) {
    value += 4;
  } else {
    value += Math.max(0, 8 - (cost / 0.1) * 8);
  }
  return value;
}

/**
 * Choose the models that can serve a request, best first.
 *
 * The report records why each catalogue model was kept or dropped, so a
 * refusal can explain the constraint instead of only reporting a failure.
 */
export function selectModels(
  request: GenerationRequest,
  context: SelectionContext,
): SelectionOutcome {
  const reports: CandidateReport[] = [];
  const eligible: ModelDescriptor[] = [];

  for (const provider of context.catalog) {
    for (const model of provider.models) {
      const reasons = reasonsFor(model, request, context);
      if (reasons.length === 0) {
        eligible.push(model);
        reports.push({
          modelId: model.id,
          label: model.label,
          provider: model.provider,
          eligible: true,
          reasons: [],
        });
      } else {
        reports.push({
          modelId: model.id,
          label: model.label,
          provider: model.provider,
          eligible: false,
          reasons,
        });
      }
    }
  }

  const explicitId = request.model?.modelId;
  const ordered: ModelDescriptor[] = [];

  if (explicitId !== undefined) {
    const found = eligible.find((model) => model.id === explicitId);
    if (found) {
      ordered.push(found);
    }
  }

  for (const fallbackId of request.model?.fallback ?? []) {
    const candidate = eligible.find((model) => model.id === fallbackId);
    if (candidate && !ordered.includes(candidate)) {
      ordered.push(candidate);
    }
  }

  const ranked = [...eligible].sort((left, right) => {
    const localDelta = Number(left.local === true) - Number(right.local === true);
    if (localDelta !== 0) {
      return localDelta;
    }
    const delta = score(right, request) - score(left, request);
    if (delta !== 0) {
      return delta;
    }
    return left.id.localeCompare(right.id);
  });

  for (const candidate of ranked) {
    if (!ordered.includes(candidate)) {
      ordered.push(candidate);
    }
  }

  let explicit: SelectionOutcome['explicit'];
  if (explicitId !== undefined) {
    const report = reports.find((entry) => entry.modelId === explicitId);
    explicit = {
      modelId: explicitId,
      known: report !== undefined,
      eligible: report?.eligible ?? false,
      reasons: report?.reasons ?? ['is not in the catalogue'],
    };
  }

  return { ordered, reports, ...(explicit !== undefined ? { explicit } : {}) };
}

export function explicitModelError(
  request: GenerationRequest,
  outcome: SelectionOutcome,
  catalog: readonly ProviderDescriptor[],
): FreeFieldError | undefined {
  const explicit = outcome.explicit;
  if (!explicit || explicit.eligible) {
    return undefined;
  }

  if (!explicit.known) {
    return {
      code: 'unsupported_capability',
      model: explicit.modelId,
      capability: request.operation,
      alternatives: catalog
        .flatMap((provider) => provider.models)
        .filter((model) => model.capabilities.operations.includes(request.operation))
        .slice(0, 8)
        .map((model) => model.id),
      message: `There is no model called ${explicit.modelId} in the catalogue.`,
      recovery: {
        remediation: `Pick one of the models the catalogue holds for ${request.operation}, or leave the model unset to let FreeField choose.`,
        retry: 'changed_request',
      },
    };
  }

  const provider = catalog.find((entry) =>
    entry.models.some((model) => model.id === explicit.modelId),
  );

  if (explicit.reasons.some((reason) => reason.includes('key is stored'))) {
    return {
      code: 'missing_credential',
      provider: provider?.id ?? 'the provider',
      keyUrl: provider?.keyUrl ?? '',
      message: `No ${provider?.id ?? 'provider'} key is stored, so ${explicit.modelId} cannot run.`,
      recovery: {
        remediation: `Store a key with \`freefield keys set ${provider?.id ?? '<provider>'}\`, or leave the model unset to use a provider you already have a key for.`,
        retry: 'changed_request',
      },
    };
  }

  return {
    code: 'unsupported_capability',
    model: explicit.modelId,
    capability: request.operation,
    alternatives: outcome.ordered.map((model) => model.id),
    message: `${explicit.modelId} cannot serve this request: ${explicit.reasons.join('; ')}.`,
    recovery: {
      remediation: `Adjust the request so ${explicit.modelId} can take it, or pick another model.`,
      retry: 'changed_request',
    },
  };
}
export function noModelError(
  request: GenerationRequest,
  outcome: SelectionOutcome,
): FreeFieldError {
  const blocked = outcome.reports.filter((report) => !report.eligible);
  const detail = blocked
    .slice(0, 6)
    .map((report) => `${report.label}: ${report.reasons.join('; ')}`)
    .join(' | ');

  const needsKey = blocked.some((report) =>
    report.reasons.some((reason) => reason.includes('key is stored')),
  );

  return {
    code: 'unsupported_capability',
    model: request.model?.modelId ?? request.operation,
    capability: request.operation,
    alternatives: outcome.ordered.map((model) => model.id),
    message: needsKey
      ? 'No model can serve this request with the keys currently stored.'
      : 'No model in the catalogue can serve this request.',
    recovery: {
      remediation: needsKey
        ? `Store a provider key with \`freefield keys set <provider>\` and run the request again. ${detail}`
        : `Relax the request or pick a different model. ${detail}`,
      retry: 'changed_request',
    },
  };
}
