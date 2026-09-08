import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Allow reverse-proxied hosts (e.g. cms.blueglobtech.com) to reach the dev server.
      allowedHosts: ['cms.blueglobtech.com', '.blueglobtech.com'],
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      // IMPORTANT: SQLite writes to database/crm.db (and its -wal/-shm files) must NOT
      // trigger a full page reload, otherwise every audit run resets the UI to the dashboard.
      watch: process.env.DISABLE_HMR === 'true' ? null : { ignored: ['**/database/**', '**/audit_worker/**'] },
    },
  };
});
