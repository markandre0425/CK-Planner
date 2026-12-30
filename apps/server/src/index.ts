import fs from 'node:fs';
import path from 'node:path';
import app from './app.js';

const DEFAULT_PORT = Number(process.env.PORT) || 3001;
const MAX_PORT_ATTEMPTS = 20;
const PORT_FILE = path.resolve(__dirname, '../.port');

function startServer(port: number, attempt = 0): void {
  const host = process.env.HOST || '127.0.0.1';
  const server = app.listen(port, host, () => {
    try {
      fs.writeFileSync(PORT_FILE, String(port), 'utf8');
    } catch {
      // Non-fatal in read-only dev environments
    }
    console.log(`[CK-Planner API] running on http://${host}:${port}`);
  });

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && attempt < MAX_PORT_ATTEMPTS) {
      const nextPort = port + 1;
      console.log(`[CK-Planner API] port ${port} in use, trying ${nextPort}...`);
      startServer(nextPort, attempt + 1);
      return;
    }
    console.error('[CK-Planner API] failed to start:', err);
    process.exit(1);
  });
}

if (!process.env.VERCEL) {
  startServer(DEFAULT_PORT);
}

export default app;
