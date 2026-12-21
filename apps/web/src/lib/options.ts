export const ASPECT_RATIOS = [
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
] as const;

export const RESOLUTIONS = [
  '512',
  '768',
  '1024',
  '1280',
  '1536',
  '2048',
  '720p',
  '1080p',
  '4k',
] as const;

export const CAMERA_MOVEMENTS = [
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
] as const;

export const LENSES = [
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
] as const;

export const FRAMINGS = [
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
] as const;

export const REFERENCE_ROLES = [
  'subject',
  'character',
  'style',
  'scene',
  'pose',
  'first_frame',
  'product',
] as const;

export type AspectRatio = (typeof ASPECT_RATIOS)[number];
export type Resolution = (typeof RESOLUTIONS)[number];
export type CameraMovement = (typeof CAMERA_MOVEMENTS)[number];
export type Lens = (typeof LENSES)[number];
export type Framing = (typeof FRAMINGS)[number];
export type ReferenceRole = (typeof REFERENCE_ROLES)[number];
