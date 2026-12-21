import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { Artifact } from '../domain/index.js';

export interface FileCollection<T> {
  put(id: string, value: T): Promise<void>;
  get(id: string): Promise<T | undefined>;
  list(): Promise<T[]>;
  remove(id: string): Promise<boolean>;
}

/**
 * One JSON file per record under a single directory.
 *
 * Records stay independently addressable, so a single corrupted file never
 * takes the whole collection down with it.
 */
export class JsonFileCollection<T> implements FileCollection<T> {
  private readonly dir: string;

  constructor(dir: string) {
    this.dir = dir;
  }

  private fileFor(id: string): string {
    if (!/^[A-Za-z0-9_.:-]+$/.test(id)) {
      throw new Error(`Unsafe record id: ${id}`);
    }
    return join(this.dir, `${id}.json`);
  }

  async put(id: string, value: T): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    const file = this.fileFor(id);
    const payload = JSON.stringify(value, null, 2);
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temp, payload);
    await rename(temp, file);
  }

  async get(id: string): Promise<T | undefined> {
    try {
      const raw = await readFile(this.fileFor(id), 'utf8');
      return JSON.parse(raw) as T;
    } catch (cause) {
      if (cause instanceof SyntaxError) {
        return this.readCorrupt(id);
      }
      return undefined;
    }
  }

  private async readCorrupt(id: string): Promise<T | undefined> {
    await new Promise((resolve) => setTimeout(resolve, 25));
    try {
      const raw = await readFile(this.fileFor(id), 'utf8');
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  async list(): Promise<T[]> {
    let names: string[];
    try {
      names = await readdir(this.dir);
    } catch {
      return [];
    }
    const records: T[] = [];
    for (const name of names.sort()) {
      if (!name.endsWith('.json')) {
        continue;
      }
      try {
        const raw = await readFile(join(this.dir, name), 'utf8');
        records.push(JSON.parse(raw) as T);
      } catch {
        // A record that cannot be read is skipped, not fatal.
      }
    }
    return records;
  }

  async remove(id: string): Promise<boolean> {
    try {
      await rm(this.fileFor(id), { force: true });
      return true;
    } catch {
      return false;
    }
  }
}

export interface StoredArtifact {
  readonly artifact: Artifact;
  readonly file: string;
}

const EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
};

export function extensionFor(mimeType: string): string {
  return EXTENSIONS[mimeType] ?? '.bin';
}

export function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export class ArtifactStore {
  private readonly dir: string;
  private readonly metadata: JsonFileCollection<Artifact>;

  constructor(dataDir: string) {
    this.dir = join(dataDir, 'artifacts');
    this.metadata = new JsonFileCollection<Artifact>(join(dataDir, 'artifact-meta'));
  }

  async write(artifact: Artifact, bytes: Uint8Array): Promise<StoredArtifact> {
    await mkdir(this.dir, { recursive: true });
    const file = join(this.dir, `${artifact.id}${extensionFor(artifact.mimeType)}`);
    await writeFile(file, bytes);
    const withDigest: Artifact = {
      ...artifact,
      bytes: bytes.byteLength,
      sha256: sha256(bytes),
      uri: file,
    };
    await this.metadata.put(artifact.id, withDigest);
    return { artifact: withDigest, file };
  }

  async get(artifactId: string): Promise<Artifact | undefined> {
    return this.metadata.get(artifactId);
  }

  async list(limit?: number): Promise<Artifact[]> {
    const all = await this.metadata.list();
    all.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    return limit === undefined ? all : all.slice(0, limit);
  }
}

export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true });
}

export async function writeJson(file: string, value: unknown): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(value, null, 2));
}
