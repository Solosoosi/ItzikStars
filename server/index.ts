// Starts the game:  `npm start` for real, `npm run dev` while making changes.

import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createGameServer } from './app.ts';
import { serveFiles } from './files.ts';

const PORT = Number(process.env.PORT ?? 3000);
const dev = process.argv.includes('--dev');
const website = fileURLToPath(new URL('../dist', import.meta.url));

if (!dev && !existsSync(website)) {
  console.error('The website is not built yet. Run "npm run build" first, or use "npm run dev".');
  process.exit(1);
}

/** Which version of the website this is. `npm run build` writes it down. */
function readBuild(): string | undefined {
  try {
    return (JSON.parse(readFileSync(`${website}/build.json`, 'utf8')) as { build: string }).build;
  } catch {
    return undefined;
  }
}

let pages: Parameters<typeof createGameServer>[0] = serveFiles(website);
const server = createGameServer((req, res) => pages(req, res), { build: dev ? undefined : readBuild() });

if (dev) {
  // Vite serves the client straight from the source files and reloads the page on changes.
  const { createServer } = await import('vite');
  const vite = await createServer({
    server: { middlewareMode: true, hmr: { server: server.http }, allowedHosts: true },
    appType: 'spa',
  });
  pages = (req, res) => vite.middlewares(req, res);
}

server.http.listen(PORT, () => {
  const wifi = Object.values(networkInterfaces())
    .flat()
    .filter((n) => n?.family === 'IPv4' && !n.internal)
    .map((n) => `http://${n?.address}:${PORT}`);
  console.log(`\nItzikStars is running!\n  On this computer:    http://localhost:${PORT}`);
  if (wifi.length) console.log(`  On the same Wi-Fi:   ${wifi.join('  ')}`);
  console.log();
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close().then(() => process.exit(0));
    // Do not wait forever for slow connections.
    setTimeout(() => process.exit(0), 2000).unref();
  });
}
