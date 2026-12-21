import { z } from 'zod';

const operationSchema = z.enum([
  'image.generate',
  'image.edit',
  'image.upscale',
  'video.generate',
  'video.image_to_video',
  'video.extend',
  'video.lipsync',
  'video.motion_control',
]);

const aspectRatioSchema = z.enum([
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
]);

const resolutionSchema = z.enum([
  '512',
  '768',
  '1024',
  '1280',
  '1536',
  '2048',
  '720p',
  '1080p',
  '4k',
]);

const movementSchema = z.enum([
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
]);

const lensSchema = z.enum([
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
]);

const framingSchema = z.enum([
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
]);

const referenceRoleSchema = z.enum([
  'subject',
  'character',
  'style',
  'scene',
  'pose',
  'first_frame',
  'last_frame',
  'product',
  'logo',
  'mask',
  'audio',
]);

const referenceSourceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('path'), path: z.string().min(1) }),
  z.object({ kind: z.literal('url'), url: z.string().min(1) }),
  z.object({ kind: z.literal('artifact'), artifactId: z.string().min(1) }),
]);

const referenceSchema = z.object({
  role: referenceRoleSchema,
  source: referenceSourceSchema,
  label: z.string().optional(),
  weight: z.number().optional(),
});

const cameraSchema = z.object({
  movement: movementSchema.optional(),
  lens: lensSchema.optional(),
  framing: framingSchema.optional(),
  depthOfField: z.boolean().optional(),
  lighting: z.string().optional(),
  notes: z.string().optional(),
});

export const generationRequestSchema = z.object({
  operation: operationSchema,
  prompt: z.string().min(1).max(8000),
  negativePrompt: z.string().max(4000).optional(),
  references: z.array(referenceSchema).max(12).optional(),
  durationSeconds: z.number().int().positive().max(120).optional(),
  aspectRatio: aspectRatioSchema.optional(),
  resolution: resolutionSchema.optional(),
  seed: z.number().int().optional(),
  style: z.string().optional(),
  camera: cameraSchema.optional(),
  modelId: z.string().optional(),
  fallback: z.array(z.string()).optional(),
  extra: z.record(z.unknown()).optional(),
  projectId: z.string().optional(),
  label: z.string().optional(),
  intent: z.enum(['general', 'anime']).optional(),
});

export const characterSchema = z.object({
  name: z.string().min(1).max(120),
  kind: z.enum(['human', 'anime', 'product', 'creature']),
  description: z.string().max(4000),
  referenceArtifactIds: z.array(z.string()).optional(),
  styleId: z.string().optional(),
  negativeDescriptor: z.string().max(2000).optional(),
});

export const sheetRequestSchema = z.object({
  styleId: z.string().min(1),
});

export const shotSchema = z.object({
  prompt: z.string().min(1).max(8000),
  camera: cameraSchema.optional(),
  durationSeconds: z.number().int().positive().max(120).optional(),
  referenceRoles: z.array(referenceRoleSchema).optional(),
  notes: z.string().max(2000).optional(),
});

export const projectSchema = z.object({
  title: z.string().max(200),
  shots: z.array(shotSchema).min(1).max(64),
  aspectRatio: aspectRatioSchema.optional(),
  resolution: resolutionSchema.optional(),
  characterId: z.string().optional(),
  styleId: z.string().optional(),
  modelId: z.string().optional(),
});
