import type { AspectRatio, ReferenceRole, Resolution } from './capability.js';
import type { CameraDirection, ReferenceInput } from './request.js';

export type CharacterKind = 'human' | 'anime' | 'product' | 'creature';

/**
 * A reusable identity.
 *
 * The FreeField equivalent of a Soul ID: one set of reference artifacts and a
 * written identity descriptor that later generations reuse as conditioning.
 */
export interface CharacterProfile {
  readonly id: string;
  readonly name: string;
  readonly kind: CharacterKind;
  readonly description: string;
  readonly referenceArtifactIds: readonly string[];
  readonly styleId?: string;
  readonly negativeDescriptor?: string;
  readonly views: readonly CharacterView[];
  readonly createdAt: string;
  readonly updatedAt: string;
}

export type ShotState =
  | 'planned'
  | 'keyframing'
  | 'animating'
  | 'rendered'
  | 'failed';

export interface CinemaShot {
  readonly id: string;
  readonly index: number;
  readonly prompt: string;
  readonly camera: CameraDirection;
  readonly durationSeconds: number;
  readonly aspectRatio: AspectRatio;
  readonly referenceRoles: readonly ReferenceRole[];
  readonly keyframeArtifactId?: string;
  readonly clipArtifactId?: string;
  readonly jobIds: readonly string[];
  readonly state: ShotState;
  readonly notes?: string;
}

export interface CinemaProject {
  readonly id: string;
  readonly title: string;
  readonly shots: readonly CinemaShot[];
  readonly aspectRatio: AspectRatio;
  readonly resolution: Resolution;
  readonly characterId?: string;
  readonly styleId?: string;
  readonly modelId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AnimeStyle {
  readonly id: string;
  readonly label: string;
  readonly promptFragment: string;
  readonly negativeFragment?: string;
  readonly palette?: readonly string[];
  readonly preferredModelIds: readonly string[];
  readonly notes?: string;
}

export type CharacterViewAngle =
  | 'front'
  | 'three_quarter'
  | 'profile'
  | 'back'
  | 'expression';

export interface CharacterView {
  readonly angle: CharacterViewAngle;
  readonly artifactId: string;
  readonly prompt?: string;
}

export type AdVariantState = 'planned' | 'rendering' | 'rendered' | 'failed';

export interface AdVariant {
  readonly id: string;
  readonly hook: string;
  readonly angle?: string;
  readonly durationSeconds?: number;
  readonly jobIds: readonly string[];
  readonly artifactId?: string;
  readonly state: AdVariantState;
}

export interface AdCampaign {
  readonly id: string;
  readonly name: string;
  readonly productDescription: string;
  readonly references: readonly ReferenceInput[];
  readonly variants: readonly AdVariant[];
  readonly aspectRatio: AspectRatio;
  readonly operation: 'image.generate' | 'video.image_to_video';
  readonly modelId?: string;
  readonly styleId?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}
