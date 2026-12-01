import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, smartschoolConfigured } from '../config.js';
import { query, one } from '../db.js';
import { issueToken, requireUser, verifyPassword, loadActor } from '../auth.js';
import { audit } from '../audit.js';
import { sendJson, readJson, badRequest, HttpError, serializeCookie, clientIp } from '../lib/http.js';
import { rateLimit } from '../lib/rate-limit.js';
import { buildAuthorizeUrl, newStateCookie, checkState, clearStateCookie, loginWithSmartschool } from '../sso.js';
import { ALLOWED_EXTENSIONS } from '../uploads.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
let changelog = '';
try {
  changelog = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
} catch {
  /* optioneel */
}
export const VERSION = pkg.version;

function sessionCookie(userId) {
  return serializeCookie(config.cookieName, issueToken(userId), { maxAge: config.sessionHours * 3600 });
}

function limit(req, bucket, max, windowMs) {
  const r = rateLimit(`${bucket}:${clientIp(req)}`, max, windowMs);
  if (!r.ok) throw new HttpError(429, `Te veel pogingen. Probeer opnieuw over ${Math.ceil(r.retryAfter / 60)} minuten.`);
}

export function registerCoreRoutes(router) {
  router.get('/api/health', async (_req, res) => {
    await query('SELECT 1');
    sendJson(res, 200, { ok: true, version: VERSION });
  });

  router.get('/api/version', async (_req, res) => {
    sendJson(res, 200, { version: VERSION, changelog });
  });

  router.get('/api/auth/options', async (_req, res) => {
    sendJson(res, 200, { smartschool: smartschoolConfigured(), localLogin: config.localLogin, version: VERSION });
  });

  // ---- Smartschool OAuth (ICT-paspoortflow) ----
  router.get('/api/sso/config', async (req, res) => {
    if (!smartschoolConfigured()) throw new HttpError(503, 'Smartschool-aanmelding is nog niet geconfigureerd.');
    limit(req, 'sso', 20, 10 * 60 * 1000);
    const { state, cookie } = newStateCookie();
    sendJson(res, 200, { authorizeUrl: buildAuthorizeUrl(state) }, { 'Set-Cookie': cookie });
  });

  router.post('/api/sso/token', async (req, res) => {
    limit(req, 'sso', 20, 10 * 60 * 1000);
    const { code, state } = await readJson(req);
    if (!code || typeof code !== 'string') throw badRequest('Aanmeldcode ontbreekt.');
    if (!checkState(req, state)) throw badRequest('Aanmeldsessie verlopen of ongeldig. Probeer opnieuw.');
    const { userId, created } = await loginWithSmartschool(code);
    req.actor = await loadActor(userId);
    if (!req.actor) throw new HttpError(403, 'Account niet actief.');
    await audit(req, created ? 'auth.login.first' : 'auth.login', 'user', userId, { method: 'smartschool' });
    sendJson(res, 200, { user: req.actor }, { 'Set-Cookie': [sessionCookie(userId), clearStateCookie()] });
  });

  // ---- Lokale aanmelding (test-/noodaccounts, enkel als LOCAL_LOGIN=1) ----
  router.post('/api/auth/login', async (req, res) => {
    if (!config.localLogin) throw new HttpError(404, 'Lokale aanmelding is uitgeschakeld.');
    limit(req, 'login', 10, 10 * 60 * 1000);
    const { username, password } = await readJson(req);
    const u = await one('SELECT * FROM users WHERE username = ? AND password_hash IS NOT NULL', [String(username || '').trim().toLowerCase()]);
    const ok = u && u.is_active && (await verifyPassword(String(password || ''), u.password_hash));
    if (!ok) {
      await audit(req, 'auth.login.failed', 'user', u?.id ?? null, { username: String(username || '').slice(0, 64) });
      throw new HttpError(401, 'Onjuiste gebruikersnaam of wachtwoord.');
    }
    await query('UPDATE users SET last_login = NOW() WHERE id = ?', [u.id]);
    req.actor = await loadActor(u.id);
    await audit(req, 'auth.login', 'user', u.id, { method: 'lokaal' });
    sendJson(res, 200, { user: req.actor }, { 'Set-Cookie': sessionCookie(u.id) });
  });

  router.post('/api/auth/logout', async (_req, res) => {
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': serializeCookie(config.cookieName, '', { maxAge: 0 }) });
  });

  router.get('/api/me', async (req, res) => {
    const actor = await requireUser(req);
    sendJson(res, 200, { user: actor, version: VERSION });
  });

  router.get('/api/lookups', async (req, res) => {
    await requireUser(req);
    const [classes, periods, subjects, grades, streams, schoolYears, types, languages, tagCategories, tags, authors, teachers] = await Promise.all([
      query(
        `SELECT c.id, c.name, c.grade_id, c.stream_id, g.name AS grade, g.graad FROM classes c
           LEFT JOIN grades g ON g.id = c.grade_id WHERE c.is_active = 1 ORDER BY g.sort_order, c.sort_order, c.name`
      ),
      query('SELECT id, name FROM periods WHERE is_active = 1 ORDER BY sort_order, name'),
      query('SELECT id, name, code FROM subjects WHERE is_active = 1 ORDER BY name'),
      query('SELECT id, name, graad FROM grades WHERE is_active = 1 ORDER BY sort_order, name'),
      query('SELECT id, name, code FROM streams WHERE is_active = 1 ORDER BY name'),
      query('SELECT id, label, is_current FROM school_years WHERE is_active = 1 ORDER BY label DESC'),
      query('SELECT id, name FROM material_types WHERE is_active = 1 ORDER BY sort_order, name'),
      query('SELECT code, name FROM languages WHERE is_active = 1 ORDER BY sort_order, name'),
      query('SELECT id, name, is_managed FROM tag_categories ORDER BY sort_order, name'),
      query(
        `SELECT tg.id, tg.name, tg.category_id, COUNT(mt.material_id) AS uses FROM tags tg
           LEFT JOIN material_tags mt ON mt.tag_id = tg.id GROUP BY tg.id ORDER BY tg.name`
      ),
      query(
        `SELECT DISTINCT u.id, TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS name, u.last_name
           FROM users u JOIN materials m ON m.author_id = u.id AND m.deleted_at IS NULL ORDER BY u.last_name`
      ),
      query(
        `SELECT DISTINCT u.id, TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS name, u.last_name
           FROM users u JOIN material_users mu ON mu.user_id = u.id ORDER BY u.last_name`
      ),
    ]);
    sendJson(res, 200, {
      classes: classes.map((c) => ({ id: c.id, name: c.name, gradeId: c.grade_id, streamId: c.stream_id, grade: c.grade, graad: c.graad })),
      periods,
      subjects,
      grades,
      streams,
      schoolYears: schoolYears.map((y) => ({ id: y.id, label: y.label, isCurrent: Boolean(y.is_current) })),
      types,
      languages,
      tagCategories: tagCategories.map((c) => ({
        id: c.id,
        name: c.name,
        isManaged: Boolean(c.is_managed),
        tags: tags.filter((t) => t.category_id === c.id).map((t) => ({ id: t.id, name: t.name, uses: Number(t.uses) })),
      })),
      authors: authors.map(({ id, name }) => ({ id, name })),
      teachers: teachers.map(({ id, name }) => ({ id, name })),
      upload: { maxMb: config.maxUploadMb, maxFiles: config.maxFilesPerUpload, extensions: ALLOWED_EXTENSIONS },
    });
  });
}
