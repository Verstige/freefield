import type { GenerationOperation } from './capability.js';

export type EvidenceKind =
  | 'request'
  | 'provider_response'
  | 'artifact'
  | 'source_asset'
  | 'log';

export interface EvidenceRef {
  readonly id: string;
  readonly kind: EvidenceKind;
  readonly summary: string;
  readonly producedBy: string;
  readonly createdAt: string;
  readonly digest?: string;
  readonly locator?: string;
}

export interface Provenance {
  readonly provider: string;
  readonly model: string;
  readonly operation: GenerationOperation;
  readonly prompt: string;
  readonly negativePrompt?: string;
  readonly seed?: number;
  readonly durationSeconds?: number;
  readonly aspectRatio?: string;
  readonly resolution?: string;
  readonly style?: string;
  readonly camera?: Record<string, unknown>;
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly evidence: readonly EvidenceRef[];
  readonly costUsd?: number;
  readonly createdAt: string;
}
