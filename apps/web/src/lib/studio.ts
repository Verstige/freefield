import { createFreeField, type FreeFieldApi } from '@freefield/core';
import { homedir } from 'node:os';
import path from 'node:path';

export const dataDir =
  process.env.FREEFIELD_DATA_DIR ?? path.join(homedir(), '.freefield');

type StudioGlobal = typeof globalThis & {
  __freefieldStudio?: Promise<FreeFieldApi>;
};

/**
 * The studio instance is cached on globalThis so a hot reload in Next.js does
 * not leave a second set of file handles and credential caches behind.
 */
export function getStudio(): Promise<FreeFieldApi> {
  const scope = globalThis as StudioGlobal;
  if (!scope.__freefieldStudio) {
    scope.__freefieldStudio = createFreeField({ dataDir }).catch((cause: unknown) => {
      scope.__freefieldStudio = undefined;
      throw cause;
    });
  }
  return scope.__freefieldStudio;
}
