import fs from 'node:fs';
import path from 'node:path';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { getAuthenticatedSession, SessionPayload } from './auth.js';
import boothRouter from './boothRoutes.js';
import router from './routes.js';

if (!process.env.VERCEL) {
  try {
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
  : [];

if (corsOrigins.length > 0) {
  app.use(cors({ origin: corsOrigins, credentials: true }));
} else if (!process.env.VERCEL && process.env.NODE_ENV !== 'production') {
  app.use(cors({ origin: /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, credentials: true }));
}

app.use('/api/ai', express.json({ limit: '10mb' }));
app.use('/api/booth', express.json({ limit: '5mb' }), boothRouter);
app.use(express.json({ limit: '2mb' }));

// Routes
app.get(['/health', '/api/health'], (_req, res) => {
  res.json({ status: 'ok', service: 'CK-Planner API' });
});

app.use('/api', router);

const GENERATOR_DIR = [
  path.resolve(__dirname, '../generator'),
  path.resolve(__dirname, '../../../generator'),
  path.resolve(process.cwd(), 'generator'),
].find((candidate) => fs.existsSync(candidate));

app.use('/generator', (req: Request, res: Response, next: NextFunction) => {
  let session: SessionPayload | null = null;
  try {
    session = getAuthenticatedSession(req);
  } catch {
    session = null;
  }

  if (!session || session.r !== 'admin') {
    if (req.method === 'GET' && (req.path === '/' || req.path === '' || req.path === '/index.html')) {
      res.redirect(302, '/');
      return;
    }
    res.status(session ? 403 : 401).json({
      error: session ? 'Admin access required.' : 'Unauthorized',
    });
    return;
  }

  if (req.originalUrl === '/generator' || req.originalUrl.startsWith('/generator?')) {
    const qs = req.originalUrl.slice('/generator'.length);
    res.redirect(302, `/generator/${qs}`);
    return;
  }

  res.setHeader('Cache-Control', 'private, no-store');
  next();
});

if (GENERATOR_DIR) {
  app.use('/generator', express.static(GENERATOR_DIR, { index: 'index.html' }));
}

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[CK-Planner API Error]', err);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default app;
