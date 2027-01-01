import { existsSync, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import game from '../game/package.json' with { type: 'json' };

// What both sites have beside their own page: the files in `public`, and the notices that the
// packages used ask for. Vite's own list leaves out NOTICE files.
export const publicDir = '../shared/public';

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
function licenses() {
  const parts = Object.keys(game.dependencies)
    .filter((name) => name !== 'shared')
    .map((name) => {
      const folder = new URL(`../../node_modules/${name}/`, import.meta.url),
        files = ['LICENSE', 'LICENSE.md', 'NOTICE']
          .map((file) => new URL(file, folder))
          .filter((file) => existsSync(file));
      if (!files.length) throw new Error(`${name} has no license to show`);
      return `<h2>${name}</h2>${files
        .map((file) => `<pre>${escape(readFileSync(file, 'utf8'))}</pre>`)
        .join('')}`;
    });
  return `<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width"><title>Licenses</title><link rel="stylesheet" href="/about.css"><main><h1>Software licenses</h1>${parts.join('')}</main></html>`;
}

export const notices: Plugin = {
  name: 'notices',
  configureServer({ middlewares }) {
    middlewares.use('/licenses.html', (_, response) => {
      response.setHeader('Content-Type', 'text/html');
      response.end(licenses());
    });
  },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'licenses.html', source: licenses() });
  },
};
