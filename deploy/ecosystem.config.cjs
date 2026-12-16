const path = require('node:path');

const deployPath = process.env.DEPLOY_PATH || '/var/www/pos-sawit';
const currentDir = path.join(deployPath, 'current');
const logsDir = path.join(deployPath, 'shared', 'logs');

/**
 * Konfigurasi PM2 Production Process Manager untuk POS Sawit & Pupuk.
 * Menggunakan symlink `current/` sebagai `cwd` agar perpindahan symlink atomik
 * berjalan mulus bersama `pm2 startOrReload deploy/ecosystem.config.cjs --update-env`.
 */
module.exports = {
  apps: [
    {
      name: 'pos-api',
      cwd: currentDir,
      script: 'apps/api/dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      exp_backoff_restart_delay: 500,
      max_memory_restart: '512M',
      // Grace period lebih panjang agar job background (Export Excel & Backup/Restore) selesai bersih saat SIGTERM.
      kill_timeout: 20000,
      listen_timeout: 10000,
      merge_logs: true,
      out_file: path.join(logsDir, 'api-out.log'),
      error_file: path.join(logsDir, 'api-error.log'),
      env: {
        NODE_ENV: 'production',
      },
    },
    {
      name: 'pos-web',
      cwd: currentDir,
      script: 'apps/web/server.mjs',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_restarts: 10,
      exp_backoff_restart_delay: 500,
      max_memory_restart: '512M',
      kill_timeout: 10000,
      listen_timeout: 10000,
      merge_logs: true,
      out_file: path.join(logsDir, 'web-out.log'),
      error_file: path.join(logsDir, 'web-error.log'),
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
