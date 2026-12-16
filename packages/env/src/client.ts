import { z } from 'zod';

declare const __POS_VITE_API_BASE_URL__: string | undefined;
declare const __POS_VITE_APP_NAME__: string | undefined;

interface ImportMetaWithEnv {
  readonly env?: Readonly<Record<string, string | boolean | undefined>>;
}

const clientEnvSchema = z.object({
  VITE_APP_NAME: z.string().min(1).default('POS Sawit & Pupuk'),
  VITE_API_BASE_URL: z.string().default(''),
});

export type ClientEnv = z.infer<typeof clientEnvSchema>;

export function getClientEnv(): ClientEnv {
  const metaEnv = (import.meta as unknown as ImportMetaWithEnv).env;
  const rawApiBase = metaEnv?.['VITE_API_BASE_URL'];
  const rawAppName = metaEnv?.['VITE_APP_NAME'];

  const apiBase =
    typeof __POS_VITE_API_BASE_URL__ === 'string'
      ? __POS_VITE_API_BASE_URL__
      : typeof rawApiBase === 'string'
        ? rawApiBase
        : '';
  const appName =
    typeof __POS_VITE_APP_NAME__ === 'string'
      ? __POS_VITE_APP_NAME__
      : typeof rawAppName === 'string'
        ? rawAppName
        : 'POS Sawit & Pupuk';

  return clientEnvSchema.parse({
    VITE_APP_NAME: appName,
    VITE_API_BASE_URL: apiBase,
  });
}
