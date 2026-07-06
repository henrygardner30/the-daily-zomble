import { defineConfig } from 'vite';
import { devvit } from '@devvit/start/vite';

export default defineConfig({
  plugins: [
    devvit({
      client: {
        build: {
          chunkSizeWarningLimit: 2000,
          // No sourcemaps in the deployed web view: the client map was ~11MB and
          // timed out Devvit's asset upload on every playtest. (Debug locally with
          // dev:local, which builds its own maps.)
          sourcemap: false,
        },
      },
    }),
  ],
});
