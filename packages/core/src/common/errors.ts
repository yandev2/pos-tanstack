import type { ErrorCode } from '@repo/contracts';

export type DomainHttpStatus = 400 | 401 | 403 | 404 | 409 | 422;

export class DomainError extends Error {
  readonly code: ErrorCode;
  readonly statusCode: DomainHttpStatus;
  readonly details?: unknown;

  constructor(code: ErrorCode, statusCode: DomainHttpStatus, message: string, details?: unknown) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

const SENSITIVE_ERROR_PATTERNS: readonly RegExp[] = [
  /failed query:/i,
  /\b(select|insert\s+into|update|delete\s+from|alter\s+table|drop\s+table)\s+["`a-z_]/i,
  /\b(postgreserror|drizzlequeryerror|sqlstate|syntax error at or near)\b/i,
  /\b(relation|column|constraint)\s+"[^"]+"/i,
  /\b(econnrefused|etimedout|enotfound|enoent|eacces|epipe)\b/i,
  /\bat\s+(file:\/\/|[a-z]:\\|\/(?:var|usr|home|opt|app)\/)/i,
  /node_modules/i,
];

/**
 * Prevents leaking internal SQL, database schema, stack traces, or filesystem paths
 * to client responses or persisted user-facing error fields.
 */
export function sanitizePublicErrorMessage(
  raw: string | null | undefined,
  fallback = 'Terjadi kesalahan internal pada server.',
): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  for (const pattern of SENSITIVE_ERROR_PATTERNS) {
    if (pattern.test(trimmed)) {
      return fallback;
    }
  }
  return trimmed.slice(0, 240);
}

/**
 * Converts an unknown thrown error into a safe Indonesian user-facing message.
 * Only explicit DomainError messages are exposed; all database/runtime errors
 * collapse to a generic message while full details stay in server logs.
 */
export function toSafeUserErrorMessage(
  err: unknown,
  fallback = 'Terjadi kesalahan internal pada server.',
): string {
  if (err instanceof DomainError) {
    return sanitizePublicErrorMessage(err.message, fallback);
  }
  return fallback;
}
