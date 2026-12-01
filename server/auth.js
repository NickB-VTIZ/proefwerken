// Server-side sessies — zelfde tokenformaat als het ICT-paspoort: `userId.expires.signature`
// (HMAC-SHA256 met AUTH_SECRET). Rechten worden ALTIJD opnieuw uit de database gelezen,
// nooit uit het token. Het token wordt als HttpOnly-cookie bewaard (zodat ook downloads via
// gewone links beveiligd zijn); een Authorization: Bearer-header werkt ook (API/tests).
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from './config.js';
import { query, one } from './db.js';
import { HttpError, parseCookies } from './lib/http.js';

const scrypt = promisify(crypto.scrypt);

function sign(payload) {
  return crypto.createHmac('sha256', config.authSecret).update(payload).digest('base64url');
}

export function issueToken(userId, now = Date.now()) {
  const expires = now + config.sessionHours * 3600 * 1000;
  const payload = `${userId}.${expires}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyToken(token, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [uid, exp, sig] = parts;
  if (!/^\d+$/.test(uid) || !/^\d+$/.test(exp)) return null;
  const expected = Buffer.from(sign(`${uid}.${exp}`));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  if (Number(exp) < now) return null;
  return { userId: Number(uid), expires: Number(exp) };
}

// Wachtwoorden enkel voor lokale test-/noodaccounts (scrypt, geen externe afhankelijkheid).
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(pw), salt, 64);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(pw, stored) {
  if (!stored || !stored.startsWith('scrypt$')) return false;
  const [, saltB64, keyB64] = stored.split('$');
  const key = await scrypt(String(pw), Buffer.from(saltB64, 'base64'), 64);
  const ref = Buffer.from(keyB64, 'base64');
  return ref.length === key.length && crypto.timingSafeEqual(ref, key);
}

export function tokenFromRequest(req) {
  const h = String(req.headers.authorization || '');
  if (h.startsWith('Bearer ')) return { token: h.slice(7).trim(), via: 'header' };
  const c = parseCookies(req)[config.cookieName];
  return c ? { token: c, via: 'cookie' } : { token: null, via: null };
}

export function isSuperAdminRow(row) {
  return Boolean(row?.sso_user_id && config.superadminSsoIds.includes(String(row.sso_user_id)));
}

export async function loadActor(userId) {
  const row = await one(
    `SELECT id, sso_user_id, sso_username, username, first_name, last_name, email, role, is_active, is_demo
       FROM users WHERE id = ?`,
    [userId]
  );
  if (!row || !row.is_active) return null;
  const superadmin = isSuperAdminRow(row);
  const subjects =
    row.role === 'vakgroepbeheerder'
      ? (await query('SELECT subject_id FROM user_subjects WHERE user_id = ?', [row.id])).map((r) => r.subject_id)
      : [];
  return {
    id: row.id,
    name: `${row.first_name} ${row.last_name}`.trim() || row.username || row.sso_username || `#${row.id}`,
    firstName: row.first_name,
    lastName: row.last_name,
    email: row.email,
    // Superadmins (SUPERADMIN_SSO_IDS) zijn altijd beheerder, ongeacht de DB-rol.
    role: superadmin ? 'beheerder' : row.role,
    isSuperAdmin: superadmin,
    subjectIds: subjects,
    authMethod: row.sso_user_id ? 'smartschool' : 'lokaal',
  };
}

/** Geeft de aangemelde gebruiker terug of gooit 401. */
export async function requireUser(req) {
  if (req.actor) return req.actor;
  const { token, via } = tokenFromRequest(req);
  const v = verifyToken(token);
  if (!v) throw new HttpError(401, 'Niet aangemeld.');
  // CSRF-bescherming: bij cookie-sessies moeten schrijfacties de custom header meesturen
  // (kan niet cross-site zonder CORS-preflight, die wij nooit toestaan).
  if (via === 'cookie' && !['GET', 'HEAD'].includes(req.method)) {
    if (req.headers['x-requested-with'] !== 'proefwerkenarchief') {
      throw new HttpError(403, 'Ongeldige aanvraag (CSRF).');
    }
  }
  const actor = await loadActor(v.userId);
  if (!actor) throw new HttpError(401, 'Account niet (meer) actief.');
  req.actor = actor;
  return actor;
}

export async function requireRole(req, ...roles) {
  const actor = await requireUser(req);
  if (!roles.includes(actor.role)) throw new HttpError(403, 'Je rol geeft geen toegang tot deze functie.');
  return actor;
}

/** Zonder exceptions: voor het serveren van /beheer (redirect i.p.v. 401). */
export async function optionalActor(req) {
  try {
    const { token } = tokenFromRequest(req);
    const v = verifyToken(token);
    return v ? await loadActor(v.userId) : null;
  } catch {
    return null;
  }
}
