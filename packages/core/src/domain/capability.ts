export type Modality = 'image' | 'video';

export type GenerationOperation =
  | 'image.generate'
  | 'image.edit'
  | 'image.upscale'
  | 'video.generate'
  | 'video.image_to_video'
  | 'video.extend'
  | 'video.lipsync'
  | 'video.motion_control';

export const ALL_OPERATIONS: readonly GenerationOperation[] = [
  'image.generate',
  'image.edit',
  'image.upscale',
  'video.generate',
  'video.image_to_video',
  'video.extend',
  'video.lipsync',
  'video.motion_control',
];

export type ReferenceRole =
  | 'subject'
  | 'character'
  | 'style'
  | 'scene'
  | 'pose'
  | 'first_frame'
  | 'last_frame'
  | 'product'
  | 'logo'
  | 'mask'
  | 'audio';

export type AspectRatio =
  | '1:1'
  | '2:3'
  | '3:2'
  | '3:4'
  | '4:3'
  | '4:5'
  | '5:4'
  | '9:16'
  | '9:21'
  | '16:9'
  | '21:9';

export const ALL_ASPECT_RATIOS: readonly AspectRatio[] = [
  '1:1',
  '2:3',
  '3:2',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '9:21',
  '16:9',
  '21:9',
];

export type Resolution =
  | '512'
  | '768'
  | '1024'
  | '1280'
  | '1536'
  | '2048'
  | '720p'
  | '1080p'
  | '4k';

export const ALL_RESOLUTIONS: readonly Resolution[] = [
  '512',
  '768',
  '1024',
  '1280',
  '1536',
  '2048',
  '720p',
  '1080p',
  '4k',
];

export type CameraMovement =
  | 'static'
  | 'pan_left'
  | 'pan_right'
  | 'tilt_up'
  | 'tilt_down'
  | 'zoom_in'
  | 'zoom_out'
  | 'dolly_in'
  | 'dolly_out'
  | 'orbit_left'
  | 'orbit_right'
  | 'crane_up'
  | 'crane_down'
  | 'tracking'
  | 'handheld'
  | 'aerial';

export const ALL_CAMERA_MOVEMENTS: readonly CameraMovement[] = [
  'static',
  'pan_left',
  'pan_right',
  'tilt_up',
  'tilt_down',
  'zoom_in',
  'zoom_out',
  'dolly_in',
  'dolly_out',
  'orbit_left',
  'orbit_right',
  'crane_up',
  'crane_down',
  'tracking',
  'handheld',
  'aerial',
];

export type Lens =
  | '14mm'
  | '18mm'
  | '24mm'
  | '35mm'
  | '50mm'
  | '85mm'
  | '135mm'
  | 'anamorphic'
  | 'macro'
  | 'tilt_shift';

export const ALL_LENSES: readonly Lens[] = [
  '14mm',
  '18mm',
  '24mm',
  '35mm',
  '50mm',
  '85mm',
  '135mm',
  'anamorphic',
  'macro',
  'tilt_shift',
];

export type Framing =
  | 'wide'
  | 'medium'
  | 'close_up'
  | 'extreme_close_up'
  | 'over_shoulder'
  | 'low_angle'
  | 'high_angle'
  | 'birds_eye'
  | 'dutch_angle'
  | 'profile';

export const ALL_FRAMINGS: readonly Framing[] = [
  'wide',
  'medium',
  'close_up',
  'extreme_close_up',
  'over_shoulder',
  'low_angle',
  'high_angle',
  'birds_eye',
  'dutch_angle',
  'profile',
];

export type AnimeAffinity = 'none' | 'secondary' | 'primary';

export interface ReferenceSupport {
  readonly max: number;
  readonly roles: readonly ReferenceRole[];
}

export interface ModelCapabilities {
  readonly operations: readonly GenerationOperation[];
  readonly references: ReferenceSupport;
  readonly durations: readonly number[];
  readonly aspectRatios: readonly AspectRatio[];
  readonly resolutions: readonly Resolution[];
  readonly supportsNegativePrompt: boolean;
  readonly supportsSeed: boolean;
  readonly supportsAudio: boolean;
  readonly supportsCameraControl: boolean;
  readonly styles: readonly string[];
  readonly maxOutputBytes?: number;
}

export interface ModelDescriptor {
  readonly id: string;
  readonly provider: string;
  readonly label: string;
  readonly family: string;
  readonly modality: Modality;
  readonly animeAffinity: AnimeAffinity;
  /** Runs on this machine with no provider key. Ranks last when a real model can serve the request. */
  readonly local?: boolean;
  readonly capabilities: ModelCapabilities;
  readonly costPerSecondUsd?: number;
  readonly costPerImageUsd?: number;
  readonly docsUrl?: string;
  readonly notes?: string;
}

export interface ProviderDescriptor {
  readonly id: string;
  readonly label: string;
  readonly requiresKey: boolean;
  readonly keyUrl: string;
  readonly keyHint: string;
  readonly keyScopes?: readonly string[];
  readonly models: readonly ModelDescriptor[];
}

export interface ModelSelection {
  /** `auto` resolves against the catalogue using the request's constraints. */
  readonly mode: 'auto' | 'explicit';
  readonly modelId?: string;
  /** Ordered provider-qualified ids tried when the selected model fails. */
  readonly fallback: readonly string[];
}
