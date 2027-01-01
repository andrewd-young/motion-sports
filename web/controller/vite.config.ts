import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { notices, publicDir } from '../shared/site.ts';

// Phone sensors need a secure origin. See "Testing on a phone" in the README.
const cert = new URL('../../certs/dev.pem', import.meta.url);
const key = new URL('../../certs/dev-key.pem', import.meta.url);
const https =
  existsSync(cert) && existsSync(key)
    ? { cert: readFileSync(cert), key: readFileSync(key) }
    : undefined;

export default defineConfig({
  plugins: [notices],
  publicDir,
  server: {
    host: true, // reachable from a phone on the same network
    // Anyone on that network can ask for files, so share only what the page uses.
    fs: { allow: ['.', '../shared', '../../node_modules'] },
    port: Number(process.env.CONTROLLER_PORT ?? 5181),
    strictPort: true,
    https,
    proxy: {
      '/api': { target: `http://${process.env.CONTROLLER_ADDR ?? '127.0.0.1:8081'}`, ws: true },
    },
  },
});
