import { defineConfig } from 'vite';
import { generatePwa } from './tools/pwa-build.mjs';

export default defineConfig({
  base: './',
  build: { target: 'safari15' },
  plugins: [{ name: 'local-offline-pwa', apply: 'build', closeBundle: () => generatePwa('dist') }],
  server: { port: 5173, strictPort: true },
});
