// Hands out the website that `npm run build` made.

import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.mp3': 'audio/mpeg',
  '.txt': 'text/plain; charset=utf-8',
};
const SQUEEZABLE = new Set(['.js', '.css', '.json', '.webmanifest', '.svg', '.txt']);

const compress = promisify(gzip);

/** Chat apps only show the picture of a link when its address is complete, and only the server knows it. */
function withFullAddress(html: string, req: IncomingMessage): string {
  const host = req.headers.host ?? '';
  if (!/^[\w.-]+(:\d+)?$/.test(host)) return html;
  const scheme = String(req.headers['x-forwarded-proto'] ?? '').startsWith('https') ? 'https' : 'http';
  return html.replace('content="./cover.jpg"', `content="${scheme}://${host}/cover.jpg"`);
}

interface CachedFile {
  body: Buffer;
  zipped: Buffer | null;
  type: string;
  etag: string;
}

export function serveFiles(where: string): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const folder = resolve(where);
  const cache = new Map<string, Promise<CachedFile | null>>();

  const load = async (path: string): Promise<CachedFile | null> => {
    const info = await stat(path).catch(() => null);
    if (!info?.isFile()) return null;
    const body = await readFile(path);
    const extension = extname(path);
    return {
      body,
      zipped: SQUEEZABLE.has(extension) && body.length > 1024 ? await compress(body) : null,
      type: TYPES[extension] ?? 'application/octet-stream',
      etag: `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`,
    };
  };

  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end();
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const path = join(folder, pathname);
    if (!path.startsWith(folder + sep) || pathname.includes('\0')) {
      res.writeHead(404).end();
      return;
    }
    // Only remember files that exist, so made-up addresses cannot fill the memory.
    let pending = cache.get(path);
    if (!pending) {
      pending = load(path);
      cache.set(path, pending);
      if (!(await pending)) cache.delete(path);
    }
    const file = await pending;
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    // Built files have a fingerprint in their name, so they never change.
    const forever = pathname.startsWith('/assets/');
    const headers: Record<string, string> = {
      'content-type': file.type,
      'cache-control': forever ? 'public, max-age=31536000, immutable' : 'no-cache',
      etag: file.etag,
      vary: 'accept-encoding',
      'x-content-type-options': 'nosniff',
    };
    if (req.headers['if-none-match'] === file.etag) {
      res.writeHead(304, headers).end();
      return;
    }
    let { body } = file;
    if (extname(path) === '.html') {
      body = Buffer.from(withFullAddress(body.toString('utf8'), req));
    } else if (file.zipped && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      headers['content-encoding'] = 'gzip';
      body = file.zipped;
    }
    headers['content-length'] = String(body.length);
    res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : body);
  };
}
