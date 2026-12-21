import { randomUUID } from 'node:crypto';

const ALPHABET = '0123456789abcdefghjkmnpqrstvwxyz';

function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

/**
 * Monotonic, lexicographically sortable identifier.
 *
 * The timestamp prefix keeps job and artifact listings in creation order
 * without an extra sort column, and the random suffix keeps ids unguessable
 * so a public artifact URL cannot be walked.
 */
export function createId(prefix: string): string {
  const now = Date.now();
  const time = Buffer.alloc(6);
  let remaining = now;
  for (let index = 5; index >= 0; index -= 1) {
    time[index] = remaining % 32;
    remaining = Math.floor(remaining / 32);
  }
  const random = new Uint8Array(10);
  globalThis.crypto.getRandomValues(random);
  return `${prefix}_${encodeBase32(time)}${encodeBase32(random)}`;
}

export function createUuid(): string {
  return randomUUID();
}
