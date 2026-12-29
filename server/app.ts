import express from 'express';
import { apiRouter } from './api.ts';
import { getDb } from './db.ts';

export function createApiApp() {
  // Ensure database schema & 4 demo accounts are initialized on startup / cold start
  getDb();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Optional strict origin CORS if frontend is hosted separately from backend
  const allowedOrigin = (process.env.ALLOWED_ORIGIN || '').trim();
  if (allowedOrigin) {
    const allowedList = allowedOrigin.split(',').map((s) => s.trim()).filter(Boolean);
    app.use((req, res, next) => {
      const origin = String(req.headers.origin || '');
      if (origin && allowedList.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  // Mount real City Care Hospital REST API at /api
  app.use('/api', apiRouter);

  // Also accept stripped paths if a proxy strips /api before invoking the handler
  app.use('/', (req, res, next) => {
    if (
      req.path.startsWith('/auth/') ||
      req.path.startsWith('/public/') ||
      req.path.startsWith('/hospital/') ||
      req.path.startsWith('/admin/') ||
      req.path.startsWith('/doctor/') ||
      req.path.startsWith('/patient/') ||
      req.path.startsWith('/patients') ||
      req.path.startsWith('/doctors') ||
      req.path.startsWith('/receptionists') ||
      req.path.startsWith('/departments') ||
      req.path.startsWith('/appointments') ||
      req.path.startsWith('/tokens') ||
      req.path.startsWith('/prescriptions') ||
      req.path.startsWith('/bills') ||
      req.path.startsWith('/medicines') ||
      req.path.startsWith('/reports/')
    ) {
      apiRouter(req, res, next);
      return;
    }
    next();
  });

  // Unknown API route returns JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
