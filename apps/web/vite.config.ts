import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const SERVER_PORT_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../server/.port'
);

function getTargetApiPort(): number {
  try {
    const parsed = Number(fs.readFileSync(SERVER_PORT_FILE, 'utf8').trim());
    return Number.isInteger(parsed) && parsed > 0 ? parsed : 3001;
  } catch {
    return 3001;
  }
}

function dynamicApiProxy(): Plugin {
  return {
    name: 'dynamic-api-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        const shouldProxy =
          url.startsWith('/api') ||
          url === '/generator' ||
          url.startsWith('/generator/') ||
          url.startsWith('/generator?');
        if (!shouldProxy) {
          next();
          return;
        }

        const port = getTargetApiPort();
        const proxyReq = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: req.url,
            method: req.method,
            headers: {
              ...req.headers,
              host: `127.0.0.1:${port}`,
            },
          },
          (proxyRes) => {
            res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
            proxyRes.pipe(res);
          }
        );

        proxyReq.on('error', () => {
          if (!res.headersSent) {
            res.writeHead(502, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `API server unreachable on port ${port}` }));
          }
        });

        req.pipe(proxyReq);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), dynamicApiProxy()],
  server: {
    port: 5173,
  },
});
