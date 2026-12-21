import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

import { err, ok, type FreeFieldError, type ReferenceInput, type Result } from '../domain/index.js';
import type { ResolvedReference } from '../providers/provider.js';
import type { ArtifactStore } from './store.js';

const MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
};

const AUDIO_EXTENSIONS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg']);

export function mimeTypeForPath(path: string): string {
  return MIME_BY_EXTENSION[extname(path).toLowerCase()] ?? 'application/octet-stream';
}

function kindFor(mimeType: string): 'image' | 'audio' {
  return AUDIO_EXTENSIONS.has(extname(mimeType)) || mimeType.startsWith('audio/')
    ? 'audio'
    : 'image';
}

function decodeDataUri(uri: string): { mimeType: string; bytes: Uint8Array } | undefined {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(uri);
  if (!match) {
    return undefined;
  }
  return { mimeType: match[1], bytes: new Uint8Array(Buffer.from(match[2], 'base64')) };
}

async function fromPath(
  reference: ReferenceInput,
  path: string,
): Promise<Result<ResolvedReference, FreeFieldError>> {
  try {
    const bytes = await readFile(path);
    const mimeType = mimeTypeForPath(path);
    return ok({
      role: reference.role,
      kind: kindFor(mimeType),
      mimeType,
      bytes: new Uint8Array(bytes),
      dataUri: `data:${mimeType};base64,${bytes.toString('base64')}`,
      filename: path.split('/').pop(),
    });
  } catch (cause) {
    return err({
      code: 'artifact_missing',
      artifactId: reference.role,
      locator: path,
      message: `The reference file could not be read: ${
        cause instanceof Error ? cause.message : String(cause)
      }`,
      recovery: {
        remediation: `Check that ${path} exists and is readable, then run the request again.`,
        retry: 'changed_request',
      },
    });
  }
}

async function fromArtifact(
  reference: ReferenceInput,
  artifactId: string,
  artifacts: ArtifactStore,
): Promise<Result<ResolvedReference, FreeFieldError>> {
  const artifact = await artifacts.get(artifactId);
  if (!artifact) {
    return err({
      code: 'artifact_missing',
      artifactId,
      message: 'That artifact is not in the library.',
      recovery: {
        remediation:
          'Generate the reference first, or pass a file path instead. The library only holds artifacts this studio produced.',
        retry: 'changed_request',
      },
    });
  }

  if (artifact.uri.startsWith('data:')) {
    const decoded = decodeDataUri(artifact.uri);
    if (!decoded) {
      return err({
        code: 'artifact_missing',
        artifactId,
        message: 'The artifact payload is not a readable data URI.',
        recovery: {
          remediation: 'Regenerate the artifact, or reference a file on disk instead.',
          retry: 'changed_request',
        },
      });
    }
    return ok({
      role: reference.role,
      kind: kindFor(decoded.mimeType),
      mimeType: decoded.mimeType,
      bytes: decoded.bytes,
      dataUri: artifact.uri,
    });
  }

  if (artifact.uri.startsWith('http://') || artifact.uri.startsWith('https://')) {
    return ok({
      role: reference.role,
      kind: kindFor(artifact.mimeType),
      mimeType: artifact.mimeType,
      url: artifact.uri,
    });
  }

  return fromPath(reference, artifact.uri);
}

/**
 * Turn caller references into something a provider can upload.
 *
 * Local files and stored artifacts become bytes plus a data URI. Remote URLs
 * stay URLs so the provider fetches them itself.
 */
export async function resolveReferences(
  references: readonly ReferenceInput[],
  artifacts: ArtifactStore,
): Promise<Result<readonly ResolvedReference[], FreeFieldError>> {
  const resolved: ResolvedReference[] = [];

  for (const reference of references) {
    switch (reference.source.kind) {
      case 'url': {
        const mimeType = mimeTypeForPath(reference.source.url.split('?')[0]);
        resolved.push({
          role: reference.role,
          kind: kindFor(mimeType),
          mimeType,
          url: reference.source.url,
        });
        break;
      }
      case 'path': {
        const result = await fromPath(reference, reference.source.path);
        if (!result.ok) {
          return result;
        }
        resolved.push(result.value);
        break;
      }
      case 'artifact': {
        const result = await fromArtifact(reference, reference.source.artifactId, artifacts);
        if (!result.ok) {
          return result;
        }
        resolved.push(result.value);
        break;
      }
    }
  }

  return ok(resolved);
}
