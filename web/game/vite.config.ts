import { createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { defineConfig, type Plugin } from 'vite';

// Save swing recordings from src/recorder.ts. Only the dev server can do this.
const recordings: Plugin = {
  name: 'recordings',
  configureServer({ middlewares }) {
    const folder = new URL('../../recordings/', import.meta.url);
    middlewares.use('/recordings/', (request, response, next) => {
      const name = request.url?.slice(1) ?? '';
      if (request.method !== 'PUT' || !/^[\d-]+\.(json|webm|mp4)$/.test(name)) {
        next();
        return;
      }
      mkdir(folder, { recursive: true })
        .then(() => pipeline(request, createWriteStream(new URL(name, folder))))
        .then(() => response.end(), next);
    });
  },
};

export default defineConfig({
  plugins: [recordings],
  server: {
    port: 5180,
    strictPort: true,
    proxy: {
      '/api': { target: `http://${process.env.GAME_ADDR ?? '127.0.0.1:8080'}`, ws: true },
    },
  },
});
