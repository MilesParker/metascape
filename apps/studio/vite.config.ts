// SPDX-License-Identifier: EPL-2.0
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { devSave } from './dev-save';

export default defineConfig({
  // Relative asset paths, so the built Studio works from any folder of a static host.
  base: './',
  plugins: [
    react(),
    tailwindcss(),
    // `npm run dev` only: writes the model files Studio saves into the repo.
    devSave(fileURLToPath(new URL('../..', import.meta.url))),
  ],
  build: {
    rollupOptions: {
      output: {
        // React and the router change rarely; keep them in a chunk browsers can cache.
        manualChunks(id: string) {
          if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return 'react';
          if (id.includes('node_modules/@tanstack/')) return 'router';
          return undefined;
        },
      },
    },
  },
});
