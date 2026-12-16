import { getClientEnv } from '@repo/env/client';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function resolveApiUrl(path: string): string {
  const base = getClientEnv().VITE_API_BASE_URL.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const url = resolveApiUrl(path);
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('content-type')) {
    headers.set('content-type', 'application/json');
  }

  const response = await fetch(url, {
    ...init,
    headers,
    credentials: 'include',
  });

  const isJson = response.headers.get('content-type')?.includes('application/json') ?? false;
  const payload = isJson ? ((await response.json()) as Record<string, unknown>) : null;

  if (!response.ok) {
    const code = typeof payload?.['code'] === 'string' ? payload['code'] : 'HTTP_ERROR';
    const message =
      typeof payload?.['message'] === 'string'
        ? payload['message']
        : `Permintaan gagal (${String(response.status)})`;
    throw new ApiClientError(response.status, code, message, payload?.['details']);
  }

  return payload as T;
}
