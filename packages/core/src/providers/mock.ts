import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { crc32, deflateSync } from 'node:zlib';

import { err, ok } from '../domain/index.js';
import type {
  AspectRatio,
  FreeFieldError,
  GenerationRequest,
  ModelDescriptor,
  ProviderDescriptor,
  Result,
  Resolution,
} from '../domain/index.js';
import { BUILT_IN_PROVIDERS } from './catalog.js';
import type {
  GenerationProvider,
  ProviderArtifact,
  ProviderCompletion,
  ProviderContext,
  ProviderProgress,
  ProviderSubmission,
} from './provider.js';

const execFileAsync = promisify(execFile);

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const DEFAULT_IMAGE_HEIGHT = 1024;
const DEFAULT_VIDEO_HEIGHT = 720;
const DEFAULT_VIDEO_DURATION_SECONDS = 5;

const descriptor = descriptorFor('mock');

/** Look up a built-in provider descriptor by its id. */
function descriptorFor(id: string): ProviderDescriptor {
  const found = BUILT_IN_PROVIDERS.find((entry) => entry.id === id);
  if (found === undefined) {
    throw new Error(`The ${id} provider descriptor is missing from BUILT_IN_PROVIDERS.`);
  }
  return found;
}

/**
 * Local placeholder provider.
 *
 * It needs no key and no network. Images are rendered by a small PNG writer
 * built on node:zlib, and videos are rendered by ffmpeg when it is on PATH.
 */
export function createMockProvider(): GenerationProvider {
  return {
    descriptor,

    async submit(
      request: GenerationRequest,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderSubmission, FreeFieldError>> {
      const size = resolveSize(request, model);
      const colour = colourFor(request.prompt);

      if (model.modality === 'video') {
        return submitVideo(request, model, context, size, colour);
      }
      return submitImage(request, model, context, size, colour);
    },

    async poll(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderProgress, FreeFieldError>> {
      return ok({
        state: 'succeeded',
        progress: 1,
        providerJobId: submission.providerJobId,
      });
    },

    async complete(
      submission: ProviderSubmission,
      model: ModelDescriptor,
      context: ProviderContext,
    ): Promise<Result<ProviderCompletion, FreeFieldError>> {
      if (submission.artifacts !== undefined && submission.artifacts.length > 0) {
        return ok({
          artifacts: submission.artifacts,
          raw: submission.raw,
        });
      }
      return ok({
        artifacts: [],
        raw: submission.raw,
      });
    },

    async validateKey(context: ProviderContext): Promise<Result<void, FreeFieldError>> {
      return ok(undefined);
    },
  };
}

export const mockProvider: GenerationProvider = createMockProvider();

interface MockSize {
  readonly width: number;
  readonly height: number;
}

/** Render a still image into a temporary PNG file. */
async function submitImage(
  request: GenerationRequest,
  model: ModelDescriptor,
  context: ProviderContext,
  size: MockSize,
  colour: MockColour,
): Promise<Result<ProviderSubmission, FreeFieldError>> {
  const directory = join(tmpdir(), 'freefield-mock');
  const path = join(directory, `mock-image-${colour.hex}-${size.width}x${size.height}.png`);

  try {
    await mkdir(directory, { recursive: true });
    const png = encodePng(size.width, size.height, colour.rgb);
    await writeFile(path, png);
  } catch (cause) {
    return err({
      code: 'internal',
      message: `The placeholder image could not be written: ${describe(cause)}`,
      recovery: {
        remediation: 'Check that the temporary directory is writable and run the job again.',
        retry: 'idempotent',
      },
    });
  }

  const artifacts: readonly ProviderArtifact[] = [
    {
      kind: 'image',
      uri: path,
      mimeType: 'image/png',
      width: size.width,
      height: size.height,
    },
  ];

  return ok({
    providerJobId: `mock-image-${colour.hex}`,
    state: 'complete',
    artifacts,
    raw: { artifacts },
  });
}

/** Render a short clip into a temporary file, with ffmpeg when it is present. */
async function submitVideo(
  request: GenerationRequest,
  model: ModelDescriptor,
  context: ProviderContext,
  size: MockSize,
  colour: MockColour,
): Promise<Result<ProviderSubmission, FreeFieldError>> {
  const durationSeconds = request.durationSeconds ?? DEFAULT_VIDEO_DURATION_SECONDS;
  const directory = join(tmpdir(), 'freefield-mock');

  if (await hasFfmpeg()) {
    const path = join(directory, `mock-video-${colour.hex}-${size.width}x${size.height}.mp4`);
    try {
      await mkdir(directory, { recursive: true });
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=0x${colour.hex}:s=${size.width}x${size.height}:d=${durationSeconds}`,
        '-f',
        'lavfi',
        '-i',
        `sine=frequency=440:duration=${durationSeconds}`,
        '-shortest',
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        path,
      ]);
    } catch (cause) {
      if (!isMissingBinary(cause)) {
        return err({
          code: 'internal',
          message: `The placeholder video could not be rendered: ${describe(cause)}`,
          recovery: {
            remediation: 'Check that ffmpeg is installed and working, then run the job again.',
            retry: 'idempotent',
          },
        });
      }
      return submitFallbackVideo(request, model, context, size, colour, durationSeconds);
    }

    const artifacts: readonly ProviderArtifact[] = [
      {
        kind: 'video',
        uri: path,
        mimeType: 'video/mp4',
        width: size.width,
        height: size.height,
        durationSeconds,
      },
    ];

    return ok({
      providerJobId: `mock-video-${colour.hex}`,
      state: 'complete',
      artifacts,
      raw: { artifacts },
    });
  }

  return submitFallbackVideo(request, model, context, size, colour, durationSeconds);
}

/** Stand in for a video when ffmpeg is not installed. */
async function submitFallbackVideo(
  request: GenerationRequest,
  model: ModelDescriptor,
  context: ProviderContext,
  size: MockSize,
  colour: MockColour,
  durationSeconds: number,
): Promise<Result<ProviderSubmission, FreeFieldError>> {
  const directory = join(tmpdir(), 'freefield-mock');
  const path = join(directory, `mock-video-${colour.hex}-${size.width}x${size.height}.png`);

  try {
    await mkdir(directory, { recursive: true });
    await writeFile(path, encodePng(size.width, size.height, colour.rgb));
  } catch (cause) {
    return err({
      code: 'internal',
      message: `The placeholder video could not be written: ${describe(cause)}`,
      recovery: {
        remediation: 'Check that the temporary directory is writable and run the job again.',
        retry: 'idempotent',
      },
    });
  }

  context.log?.('ffmpeg is not installed, so the placeholder video was written as a still image.');

  const artifacts: readonly ProviderArtifact[] = [
    {
      kind: 'image',
      uri: path,
      mimeType: 'image/png',
      width: size.width,
      height: size.height,
    },
  ];

  return ok({
    providerJobId: `mock-video-${colour.hex}`,
    state: 'complete',
    artifacts,
    raw: { artifacts, durationSeconds },
  });
}

/**
 * Work out the pixel size the request asked for.
 *
 * The resolution gives the height and the aspect ratio gives the width, so
 * the rendered clip matches what the studio asked for rather than a fixed
 * frame. Both sides are rounded to even numbers because H.264 needs that.
 */
function resolveSize(request: GenerationRequest, model: ModelDescriptor): MockSize {
  const isVideo = model.modality === 'video';
  const height = resolutionHeight(request.resolution, isVideo);
  const aspectRatio = request.aspectRatio ?? (isVideo ? '16:9' : '1:1');
  const ratio = aspectRatioParts(aspectRatio);
  const width = evenRound((height * ratio.width) / ratio.height);
  return { width, height: evenRound(height) };
}

function resolutionHeight(resolution: Resolution | undefined, isVideo: boolean): number {
  switch (resolution) {
    case '720p':
      return 720;
    case '1080p':
      return 1080;
    case '4k':
      return 2160;
    case '512':
      return 512;
    case '768':
      return 768;
    case '1024':
      return 1024;
    case '1280':
      return 1280;
    case '1536':
      return 1536;
    case '2048':
      return 2048;
    default:
      return isVideo ? DEFAULT_VIDEO_HEIGHT : DEFAULT_IMAGE_HEIGHT;
  }
}

function aspectRatioParts(aspectRatio: AspectRatio): { readonly width: number; readonly height: number } {
  const [width, height] = aspectRatio.split(':');
  const parsedWidth = Number(width);
  const parsedHeight = Number(height);
  if (!Number.isFinite(parsedWidth) || !Number.isFinite(parsedHeight) || parsedHeight === 0) {
    return { width: 1, height: 1 };
  }
  return { width: parsedWidth, height: parsedHeight };
}

function evenRound(value: number): number {
  const rounded = Math.round(value);
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

interface MockColour {
  readonly rgb: readonly [number, number, number];
  readonly hex: string;
}

/** A colour that only depends on the prompt, so the same prompt looks the same. */
function colourFor(prompt: string): MockColour {
  const digest = createHash('sha256').update(prompt).digest();
  const rgb: [number, number, number] = [digest[0] ?? 0, digest[1] ?? 0, digest[2] ?? 0];
  const hex = rgb.map((channel) => channel.toString(16).padStart(2, '0')).join('');
  return { rgb, hex };
}

/**
 * Write a PNG without any image library.
 *
 * The file holds one solid colour: an 8-bit RGB header, one filtered scanline
 * per row, and the three chunks a PNG reader needs.
 */
function encodePng(width: number, height: number, rgb: readonly [number, number, number]): Buffer {
  const bytesPerRow = width * 3;
  const raw = Buffer.alloc(height * (bytesPerRow + 1));
  for (let row = 0; row < height; row += 1) {
    const offset = row * (bytesPerRow + 1);
    raw[offset] = 0;
    for (let column = 0; column < width; column += 1) {
      const pixel = offset + 1 + column * 3;
      raw[pixel] = rgb[0];
      raw[pixel + 1] = rgb[1];
      raw[pixel + 2] = rgb[2];
    }
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 2;
  header[10] = 0;
  header[11] = 0;
  header[12] = 0;

  return Buffer.concat([
    PNG_SIGNATURE,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(typed) >>> 0, 0);
  return Buffer.concat([length, typed, checksum]);
}

let ffmpegProbe: Promise<boolean> | undefined;

/** True when ffmpeg can be run on this machine. */
async function hasFfmpeg(): Promise<boolean> {
  if (ffmpegProbe === undefined) {
    ffmpegProbe = (async () => {
      try {
        await execFileAsync('ffmpeg', ['-version']);
        return true;
      } catch (cause) {
        if (isMissingBinary(cause)) {
          return false;
        }
        return true;
      }
    })();
  }
  return ffmpegProbe;
}

/** True when a child process failed because the program is not installed. */
function isMissingBinary(cause: unknown): boolean {
  if (typeof cause === 'object' && cause !== null) {
    const code = (cause as { code?: unknown }).code;
    if (code === 'ENOENT') {
      return true;
    }
  }
  return false;
}

function describe(cause: unknown): string {
  if (cause instanceof Error) {
    return cause.message;
  }
  return String(cause);
}
