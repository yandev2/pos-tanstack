import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { config as dotenvConfig } from 'dotenv';

let loaded = false;

/**
 * Memuat file `.env` dari root monorepo (atau direktori release/current) secara idempoten.
 * Aman dipanggil sebelum membaca konfigurasi server maupun saat startup Web SSR (`server.mjs`).
 */
export function loadRootEnv(): void {
  if (loaded) return;
  loaded = true;

  let current = process.cwd();
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = resolve(current, '.env');
    if (existsSync(candidate)) {
      dotenvConfig({ path: candidate, quiet: true });
      return;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
}
