// Puts the website and the game server on one port.

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { WebSocketServer } from 'ws';
import { Hub } from './hub.ts';

type Pages = (req: IncomingMessage, res: ServerResponse) => unknown;

export interface GameServer {
  http: Server;
  hub: Hub;
  close(): Promise<void>;
}

export function createGameServer(pages: Pages, options: { build?: string } = {}): GameServer {
  const hub = new Hub(options);
  const http = createServer((req, res) => {
    // Hosting services call this to see if the game is still running, and the app to see if there is a newer version.
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ ok: true, build: options.build, ...hub.stats }));
      return;
    }
    Promise.resolve(pages(req, res)).catch((error) => {
      console.error(error);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
  });

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 });
  http.on('upgrade', (req, socket, head) => {
    // Anything else, like the live reload during development, is not ours.
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') return;
    sockets.handleUpgrade(req, socket, head, (ws) => hub.connect(ws));
  });
  hub.start();

  return {
    http,
    hub,
    close: () =>
      new Promise((resolve) => {
        hub.stop();
        for (const client of sockets.clients) client.terminate();
        http.close(() => resolve());
        http.closeAllConnections();
      }),
  };
}
