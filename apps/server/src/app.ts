import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import router from './routes.js';

if (!process.env.VERCEL) {
  try {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    for (const envPath of [
      path.resolve(__dirname, '../.env'),
      path.resolve(__dirname, '../../../.env'),
    ]) {
      if (!fs.existsSync(envPath)) continue;
      const content = fs.readFileSync(envPath, 'utf8');
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const eqIdx = line.indexOf('=');
        if (eqIdx === -1) continue;
        const key = line.slice(0, eqIdx).trim();
        let val = line.slice(eqIdx + 1).trim();
        if (
          (val.startsWith('"') && val.endsWith('"')) ||
          (val.startsWith("'") && val.endsWith("'"))
        ) {
          val = val.slice(1, -1);
        }
        if (key && process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    }
  } catch {
    // Ignore optional local .env errors
  }
}

const app = express();

const corsOrigins = process.env.CORS_ORIGIN
  ? process.env.CORS_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  : !process.env.VERCEL && process.env.NODE_ENV !== 'production'
    ? ['http://localhost:5173']
    : [];

if (corsOrigins.length > 0) {
  app.use(cors({ origin: corsOrigins, credentials: true }));
}

app.use(express.json());

// Routes
app.use('/api', router);

app.get(['/health', '/api/health'], (_req, res) => {
  res.json({ status: 'ok', service: 'CK-Planner API' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[CK-Planner API Error]', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default app;
