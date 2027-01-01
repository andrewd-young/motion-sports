import { X509Certificate } from 'node:crypto';
import { createWriteStream, existsSync, readFileSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { pipeline } from 'node:stream/promises';
import { defineConfig, type Plugin } from 'vite';
import { notices, publicDir } from '../shared/site.ts';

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

// The phone page's address on this network, for the code the game shows. Looked up each
// time, since it changes with the Wi-Fi.
function phonePage() {
  const file = new URL('../../certs/dev.pem', import.meta.url),
    key = new URL('../../certs/dev-key.pem', import.meta.url),
    cert = existsSync(file) && existsSync(key) && new X509Certificate(readFileSync(file));
  const addresses = Object.values(networkInterfaces())
    .flatMap((all) => all ?? [])
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => address);
  // A VPN has an address too, but the certificate names the one phones can reach.
  const address = addresses.find((each) => cert && cert.checkIP(each)) ?? addresses[0];
  return address
    ? `${cert ? 'https' : 'http'}://${address}:${process.env.CONTROLLER_PORT ?? 5181}`
    : '';
}
// In place of the server's answer, which is for a deployed site.
const phoneLink: Plugin = {
  name: 'phone-link',
  configureServer({ middlewares }) {
    middlewares.use('/api/phone', (_, response) => response.end(phonePage()));
  },
};

// The build writes its own script tag, without the page's request to run before painting.
const runFirst: Plugin = {
  name: 'run-first',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => html.replace('<script type="module"', '$& blocking="render"'),
  },
};

export default defineConfig({
  plugins: [notices, recordings, phoneLink, runFirst],
  publicDir,
  worker: { format: 'es' },
  server: {
    port: Number(process.env.GAME_PORT ?? 5180),
    strictPort: true,
    proxy: {
      '/api': { target: `http://${process.env.GAME_ADDR ?? '127.0.0.1:8080'}`, ws: true },
    },
  },
});
