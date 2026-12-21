import type {
  AspectRatio,
  CameraMovement,
  Framing,
  GenerationOperation,
  Lens,
  ModelSelection,
  ReferenceRole,
  Resolution,
} from './capability.js';

export type ReferenceSource =
  | { readonly kind: 'path'; readonly path: string }
  | { readonly kind: 'url'; readonly url: string }
  | { readonly kind: 'artifact'; readonly artifactId: string };

export interface ReferenceInput {
  readonly role: ReferenceRole;
  readonly source: ReferenceSource;
  readonly label?: string;
  readonly weight?: number;
}

export interface CameraDirection {
  readonly movement?: CameraMovement;
  readonly lens?: Lens;
  readonly framing?: Framing;
  readonly depthOfField?: boolean;
  readonly lighting?: string;
  readonly notes?: string;
}

export interface GenerationRequest {
  readonly operation: GenerationOperation;
  readonly prompt: string;
  readonly negativePrompt?: string;
  readonly references: readonly ReferenceInput[];
  readonly durationSeconds?: number;
  readonly aspectRatio?: AspectRatio;
  readonly resolution?: Resolution;
  readonly seed?: number;
  readonly style?: string;
  readonly camera?: CameraDirection;
  readonly model?: ModelSelection;
  readonly extra?: Readonly<Record<string, unknown>>;
  readonly projectId?: string;
  readonly label?: string;
  /** `anime` biases model selection toward anime-tuned catalogues. */
  readonly intent?: 'general' | 'anime';
}

export interface GenerationRequestInput {
  readonly operation: GenerationOperation;
  readonly prompt: string;
  readonly negativePrompt?: string;
  readonly references?: readonly ReferenceInput[];
  readonly durationSeconds?: number;
  readonly aspectRatio?: AspectRatio;
  readonly resolution?: Resolution;
  readonly seed?: number;
  readonly style?: string;
  readonly camera?: CameraDirection;
  readonly modelId?: string;
  readonly fallback?: readonly string[];
  readonly extra?: Readonly<Record<string, unknown>>;
  readonly projectId?: string;
  readonly label?: string;
  readonly intent?: 'general' | 'anime';
}

export const MAX_PROMPT_LENGTH = 8000;
export const MAX_REFERENCES = 12;

export function toGenerationRequest(input: GenerationRequestInput): GenerationRequest {
  const references = input.references ?? [];
  const model: ModelSelection | undefined =
    input.modelId !== undefined || input.fallback !== undefined
      ? {
          mode: input.modelId === undefined ? 'auto' : 'explicit',
          ...(input.modelId !== undefined ? { modelId: input.modelId } : {}),
          fallback: input.fallback ?? [],
        }
      : undefined;

  return {
    operation: input.operation,
    prompt: input.prompt,
    ...(input.negativePrompt !== undefined ? { negativePrompt: input.negativePrompt } : {}),
    references,
    ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
    ...(input.aspectRatio !== undefined ? { aspectRatio: input.aspectRatio } : {}),
    ...(input.resolution !== undefined ? { resolution: input.resolution } : {}),
    ...(input.seed !== undefined ? { seed: input.seed } : {}),
    ...(input.style !== undefined ? { style: input.style } : {}),
    ...(input.camera !== undefined ? { camera: input.camera } : {}),
    ...(model !== undefined ? { model: model } : {}),
    ...(input.extra !== undefined ? { extra: input.extra } : {}),
    ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
    ...(input.label !== undefined ? { label: input.label } : {}),
    ...(input.intent !== undefined ? { intent: input.intent } : {}),
  };
}
