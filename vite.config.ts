import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'vitest/config';
import { WEBSITE } from './shared/config.ts';

/** A short code that changes whenever something in these folders changes. */
function fingerprint(...folders: string[]): string {
  const hash = createHash('sha256');
  for (const folder of folders) {
    const files = readdirSync(join(import.meta.dirname, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort();
    for (const file of files) hash.update(file.slice(import.meta.dirname.length)).update(readFileSync(file));
  }
  return hash.digest('hex').slice(0, 10);
}

export default defineConfig(({ command }) => {
  // The page and the server compare this, so an old page knows that it has to reload.
  const build = command === 'build' ? fingerprint('client', 'shared') : '';
  process.env.VITE_BUILD = build;
  // Pictures of the brawlers stay on the device until the models are made in another way.
  process.env.VITE_LOOKS = command === 'build' ? fingerprint('client/src/view') : '';
  return {
    root: 'client',
    // Relative addresses work everywhere: on a website, in a folder of a website and inside the app.
    base: './',
    build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 900 },
    plugins: [
      {
        name: 'write-down-the-build',
        apply: 'build',
        generateBundle() {
          this.emitFile({ type: 'asset', fileName: 'build.json', source: JSON.stringify({ build }) });
        },
        // Chat apps only show the picture of a link when its address is complete.
        transformIndexHtml: (html) => (process.env.VITE_PAGES === '1' ? html.replace('content="./cover.jpg"', `content="${WEBSITE}/cover.jpg"`) : html),
      },
    ],
    test: { root: '.', include: ['tests/**/*.test.ts'] },
  };
});
