import { getServerEnv } from '@repo/env/server';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.js';

export type DbSchema = typeof schema;
export type DbClient = PostgresJsDatabase<DbSchema>;

export function createDbClient(connectionString?: string): {
  readonly db: DbClient;
  readonly sql: ReturnType<typeof postgres>;
} {
  const env = getServerEnv();
  const sql = postgres(connectionString ?? env.DATABASE_URL, {
    max: env.DB_POOL_MAX_API,
    idle_timeout: Math.ceil(env.DB_IDLE_TIMEOUT_MS / 1000),
    connect_timeout: Math.ceil(env.DB_CONNECTION_TIMEOUT_MS / 1000),
  });
  const db = drizzle(sql, { schema });
  return { db, sql };
}
