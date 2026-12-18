import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
export default defineConfig({ base: './', resolve: { alias: { '@play-hub/game-sdk': fileURLToPath(new URL('./sdk/src/index.ts', import.meta.url)) } } });
