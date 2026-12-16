import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as dotenvConfig } from 'dotenv';

let loaded = false;

function findMonorepoRoot(startDir?: string): string {
  let current = startDir ?? dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 8; depth += 1) {
    if (existsSync(resolve(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return process.cwd();
}

/**
 * Memuat file `.env` dari root monorepo (atau direktori release/current) secara idempoten.
 * Melempar error jelas jika file `.env` ada tetapi tidak dapat dibaca (mis. permission `EACCES`).
 */
export function loadRootEnv(): void {
  if (loaded) return;
  loaded = true;

  const candidates = [resolve(process.cwd(), '.env'), resolve(findMonorepoRoot(), '.env')];
  for (const candidate of candidates) {
    if (existsSync(candidate)) {
      const result = dotenvConfig({ path: candidate, override: false, quiet: true });
      if (result.error) {
        throw new Error(`Gagal membaca file environment '${candidate}': ${result.error.message}`);
      }
      return;
    }
  }
}
