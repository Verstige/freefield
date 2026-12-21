import type { GenerationOperation } from './capability.js';
import type { Provenance } from './evidence.js';

export type ArtifactKind = 'image' | 'video' | 'audio';

export interface Artifact {
  readonly id: string;
  readonly kind: ArtifactKind;
  readonly uri: string;
  readonly mimeType: string;
  readonly bytes?: number;
  readonly width?: number;
  readonly height?: number;
  readonly durationSeconds?: number;
  readonly sha256?: string;
  readonly provenance: Provenance;
  readonly createdAt: string;
  readonly label?: string;
}

export interface ArtifactRef {
  readonly id: string;
  readonly kind: ArtifactKind;
  readonly uri: string;
  readonly label?: string;
}
