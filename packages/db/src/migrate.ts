import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLogger } from '@repo/logger';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createDbClient } from './client.js';

const logger = createLogger({ service: 'db-migrate' });

export async function runMigrations(): Promise<void> {
  const { db, sql } = createDbClient();
  const currentDir = dirname(fileURLToPath(import.meta.url));
  const migrationsFolder = resolve(currentDir, '../drizzle');

  try {
    logger.info({ migrationsFolder }, 'Running PostgreSQL Drizzle migrations');
    await migrate(db, { migrationsFolder });
    logger.info('PostgreSQL migrations completed successfully');
  } finally {
    await sql.end();
  }
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  runMigrations().catch((err: unknown) => {
    logger.fatal({ err }, 'Migration failed');
    process.exitCode = 1;
  });
}
