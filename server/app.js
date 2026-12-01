import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { optionalActor } from './auth.js';
import { Router, HttpError, sendJson, applySecurityHeaders } from './lib/http.js';
import { registerCoreRoutes } from './routes/core.js';
import { registerMaterialRoutes } from './routes/materials.js';
import { registerAdminRoutes } from './routes/admin.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

export function createRouter() {
  const router = new Router();
  registerCoreRoutes(router);
  registerMaterialRoutes(router);
  registerAdminRoutes(router);
  return router;
}

function serveFile(res, file, cache) {
  const ext = path.extname(file);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache });
  fs.createReadStream(file).pipe(res);
}

async function serveStatic(req, res, pathname) {
  const dir = config.staticDir;
  const safe = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, '');
  const file = path.join(dir, safe);
  if (file.startsWith(dir + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) {
    const immutable = safe.includes(`${path.sep}assets${path.sep}`);
    return serveFile(res, file, immutable ? 'public, max-age=31536000, immutable' : 'no-cache');
  }
  // Apart beheerportaal: de beheer-bundle wordt enkel aan beheerders geserveerd.
  if (pathname === '/beheer' || pathname.startsWith('/beheer/')) {
    const actor = await optionalActor(req);
    if (!actor) {
      res.writeHead(302, { Location: `/login?next=${encodeURIComponent(pathname)}` });
      return res.end();
    }
    if (actor.role !== 'beheerder') {
      res.writeHead(302, { Location: '/?melding=geen-beheerrechten' });
      return res.end();
    }
    const beheer = path.join(dir, 'beheer', 'index.html');
    if (fs.existsSync(beheer)) return serveFile(res, beheer, 'no-store');
  }
  const index = path.join(dir, 'index.html');
  if (fs.existsSync(index)) return serveFile(res, index, 'no-cache');
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Frontend niet gebouwd. Voer "npm run build" uit.');
}

export function createHandler(router = createRouter()) {
  return async function handler(req, res) {
    applySecurityHeaders(res);
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    try {
      if (pathname.startsWith('/api/')) {
        // CSRF: elke schrijvende API-aanroep moet de custom header dragen (of een Bearer-token).
        if (!['GET', 'HEAD'].includes(req.method) && !String(req.headers.authorization || '').startsWith('Bearer ')) {
          if (req.headers['x-requested-with'] !== 'proefwerkenarchief') throw new HttpError(403, 'Ongeldige aanvraag (CSRF).');
        }
        const m = router.match(req.method === 'HEAD' ? 'GET' : req.method, pathname);
        if (!m) throw new HttpError(404, 'Onbekende API-route.');
        if (m.methodNotAllowed) throw new HttpError(405, 'Methode niet toegelaten.');
        await m.handler(req, res, { params: m.params, url });
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Methode niet toegelaten.');
      await serveStatic(req, res, pathname);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(`[fout] ${req.method} ${pathname}:`, err);
      if (res.headersSent) return res.destroy();
      sendJson(res, status, {
        error: status === 500 ? 'Er liep iets mis op de server.' : err.message,
        ...(err.extra || {}),
      });
    }
  };
}
