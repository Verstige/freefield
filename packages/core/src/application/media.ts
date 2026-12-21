import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { err, ok, type FreeFieldError, type Result } from '../domain/index.js';

const execFileAsync = promisify(execFile);

let ffmpegAvailable: boolean | undefined;

export async function hasFfmpeg(): Promise<boolean> {
  if (ffmpegAvailable !== undefined) {
    return ffmpegAvailable;
  }
  try {
    await execFileAsync('ffmpeg', ['-version']);
    ffmpegAvailable = true;
  } catch {
    ffmpegAvailable = false;
  }
  return ffmpegAvailable;
}

/**
 * Stitch ordered clips into one file.
 *
 * The clips are re-encoded rather than stream-copied because a shot list can
 * mix providers whose bitstream parameters do not match.
 */
export async function concatVideos(
  files: readonly string[],
  outputPath: string,
): Promise<Result<string, FreeFieldError>> {
  if (files.length === 0) {
    return err({
      code: 'artifact_missing',
      artifactId: 'project',
      message: 'There are no rendered shots to stitch.',
      recovery: {
        remediation: 'Render the shots first, then assemble the project.',
        retry: 'changed_request',
      },
    });
  }

  if (files.length === 1) {
    return ok(files[0]);
  }

  if (!(await hasFfmpeg())) {
    return err({
      code: 'internal',
      message: 'ffmpeg is not installed, so the shots cannot be stitched.',
      recovery: {
        remediation:
          'Install ffmpeg with `brew install ffmpeg`, then assemble the project again. Each shot is still on disk.',
        retry: 'changed_request',
      },
    });
  }

  const listFile = join(tmpdir(), `freefield-concat-${Date.now()}.txt`);
  await writeFile(
    listFile,
    files.map((file) => `file '${file.replace(/'/g, "'\\''")}'`).join('\n'),
    'utf8',
  );

  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listFile,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      outputPath,
    ]);
    return ok(outputPath);
  } catch (cause) {
    return err({
      code: 'internal',
      message: `ffmpeg could not stitch the shots: ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
      recovery: {
        remediation:
          'Check that every shot file still exists and is a readable video, then assemble the project again.',
        retry: 'changed_request',
      },
    });
  }
}
