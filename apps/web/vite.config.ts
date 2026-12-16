import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const repoRoot = resolve(fileURLToPath(new URL('../..', import.meta.url)));
  const env = loadEnv(mode, repoRoot, '');
  const apiPort = env['API_PORT'] || '4100';
  const apiTarget = `http://127.0.0.1:${apiPort}`;

  return {
    server: {
      proxy: {
        '/api': {
          target: apiTarget,
          changeOrigin: true,
        },
        '/health': {
          target: apiTarget,
          changeOrigin: true,
        },
      },
    },
    define: {
      __POS_VITE_API_BASE_URL__: JSON.stringify(env['VITE_API_BASE_URL'] ?? ''),
      __POS_VITE_APP_NAME__: JSON.stringify(env['VITE_APP_NAME'] ?? 'POS Sawit & Pupuk'),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    plugins: [tailwindcss(), tanstackStart(), viteReact()],
  };
});
