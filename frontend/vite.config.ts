import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const { VITE_BACKEND_URL } = loadEnv(mode, process.cwd());

  return {
    plugins: [
      react(),
      {
        name: 'workers-static-headers',
        apply: 'build',
        async writeBundle({ dir }, bundle) {
          if (!dir) return;

          const path = join(dir, '_headers');
          let headers = await readFile(path, 'utf8');
          if (VITE_BACKEND_URL) {
            const backend = new URL(VITE_BACKEND_URL);
            if (!['http:', 'https:'].includes(backend.protocol) || backend.username || backend.password) {
              throw new Error('VITE_BACKEND_URL must be an HTTP(S) URL without credentials.');
            }
            const websocketOrigin = backend.origin.replace(/^http/, 'ws');
            headers = headers.replace(
              "connect-src 'self'",
              `connect-src 'self' ${backend.origin} ${websocketOrigin}`,
            );
          }

          // Missing asset URLs can serve the SPA shell. Cache only emitted, hashed asset paths.
          const staticRuleCount = headers.split('\n').filter((line) => /^(\/|https?:\/\/)/.test(line)).length;
          const assetCacheRules = Object.keys(bundle)
            .filter((file) => file.startsWith('assets/'))
            .sort()
            .slice(0, Math.max(0, 100 - staticRuleCount))
            .map((file) => `/${file}\n  Cache-Control: public, max-age=31536000, immutable\n`);
          await writeFile(path, [headers, ...assetCacheRules].join('\n'));
        },
      },
    ],
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 1000,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react') || id.includes('node_modules/react-dom')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/@supabase')) {
              return 'supabase-vendor';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'icons';
            }
            if (id.includes('mockData')) {
              return 'mock-data';
            }
          },
        },
      },
    },
  };
});
