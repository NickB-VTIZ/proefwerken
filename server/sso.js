// Smartschool OAuth2 — overgenomen van de ICT-paspoortflow:
//   GET  /api/sso/config  → client krijgt de authorize-URL en stuurt de gebruiker naar Smartschool
//   Smartschool → SS_REDIRECT (/sso/callback) met ?code=…&state=…
//   POST /api/sso/token   → server wisselt code in via HTTPS POST naar /OAuth/index/token,
//                           haalt /Api/V1/fulluserinfo (fallback /Api/V1/userinfo) op,
//                           koppelt de gebruiker (sso_user_id, dan sso_username) en zet de sessie.
// Toevoeging t.o.v. ICT-paspoort: een `state`-parameter (CSRF-bescherming van de callback)
// en een weigering van leerling-/ouderaccounts.
import crypto from 'node:crypto';
import { config, smartschoolConfigured } from './config.js';
import { one, query } from './db.js';
import { HttpError, parseCookies, serializeCookie } from './lib/http.js';

const STATE_COOKIE = 'pwa_sso_state';
const BLOCKED_BASISROLES = ['leerling', 'ouder', 'student', 'pupil', 'parent'];

export function buildAuthorizeUrl(state) {
  const s = config.smartschool;
  const u = new URL(`https://${s.platform}/OAuth`);
  u.searchParams.set('client_id', s.clientId);
  u.searchParams.set('redirect_uri', s.redirect);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('scope', process.env.SS_SCOPE || 'userinfo');
  u.searchParams.set('state', state);
  return u.toString();
}

export function newStateCookie() {
  const state = crypto.randomBytes(24).toString('base64url');
  // Lax: de callback komt binnen via een cross-site redirect vanaf Smartschool.
  return { state, cookie: serializeCookie(STATE_COOKIE, state, { maxAge: 600, sameSite: 'Lax' }) };
}

export function checkState(req, given) {
  const expected = parseCookies(req)[STATE_COOKIE];
  if (!expected || !given) return false;
  const a = Buffer.from(String(expected));
  const b = Buffer.from(String(given));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export const clearStateCookie = () => serializeCookie(STATE_COOKIE, '', { maxAge: 0, sameSite: 'Lax' });

async function exchangeCode(code) {
  const s = config.smartschool;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: s.redirect,
    client_id: s.clientId,
    client_secret: s.secret,
  });
  const r = await fetch(`https://${s.platform}/OAuth/index/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(15000),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.access_token) {
    throw new HttpError(502, 'Smartschool weigerde de aanmeldcode. Probeer opnieuw aan te melden.');
  }
  return data.access_token;
}

async function fetchProfile(accessToken) {
  const s = config.smartschool;
  for (const ep of ['fulluserinfo', 'userinfo']) {
    const u = new URL(`https://${s.platform}/Api/V1/${ep}`);
    u.searchParams.set('access_token', accessToken);
    const r = await fetch(u, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) continue;
    const p = await r.json().catch(() => null);
    if (p && (p.userID || p.username)) return p;
  }
  throw new HttpError(502, 'Kon het Smartschool-profiel niet ophalen.');
}

/** Normaliseert het Smartschool-profiel tot de velden die we bewaren (dataminimalisatie). */
export function normalizeProfile(p) {
  return {
    ssoUserId: p.userID != null ? String(p.userID) : null,
    ssoUsername: p.username ? String(p.username) : null,
    firstName: String(p.name || '').slice(0, 100),
    lastName: String(p.surname || '').slice(0, 100),
    email: p.email ? String(p.email).slice(0, 190) : null,
    basisrol: String(p.basisrol || '').toLowerCase(),
    platform: String(p.platform || '').toLowerCase(),
  };
}

export function basisrolAllowed(basisrol) {
  const r = String(basisrol || '').toLowerCase();
  if (BLOCKED_BASISROLES.some((b) => r.includes(b))) return false;
  const allow = config.smartschool.allowedBasisroles;
  return allow.length ? allow.includes(r) : true;
}

/** Zoek eerst op sso_user_id (stabiel), dan op sso_username (fallback) — zoals ICT-paspoort. */
export async function matchExistingUser(profile) {
  if (profile.ssoUserId) {
    const u = await one('SELECT * FROM users WHERE sso_user_id = ?', [profile.ssoUserId]);
    if (u) return u;
  }
  if (profile.ssoUsername) {
    const u = await one('SELECT * FROM users WHERE sso_username = ?', [profile.ssoUsername]);
    if (u) return u;
  }
  return null;
}

export async function loginWithSmartschool(code) {
  if (!smartschoolConfigured()) throw new HttpError(503, 'Smartschool-aanmelding is nog niet geconfigureerd.');
  const token = await exchangeCode(code);
  const profile = normalizeProfile(await fetchProfile(token));

  // Het token komt altijd van het geconfigureerde SS_PLATFORM, dus het profiel hoort daarbij.
  if (!basisrolAllowed(profile.basisrol)) {
    throw new HttpError(403, 'Het Proefwerkenarchief is enkel toegankelijk voor personeel.');
  }

  let user = await matchExistingUser(profile);
  if (user?.is_demo) throw new HttpError(403, 'Voorbeeldaccounts kunnen niet aanmelden via Smartschool.');
  if (user && !user.is_active) throw new HttpError(403, 'Je account is gedeactiveerd. Contacteer de ICT-coördinator.');

  if (!user) {
    if (!config.smartschool.autoCreate) {
      throw new HttpError(403, 'Je hebt nog geen toegang. Vraag de beheerder om je account te activeren.');
    }
    const r = await query(
      `INSERT INTO users (sso_user_id, sso_username, first_name, last_name, email, role, last_login)
       VALUES (?, ?, ?, ?, ?, 'leerkracht', NOW())`,
      [profile.ssoUserId, profile.ssoUsername, profile.firstName, profile.lastName, profile.email]
    );
    return { userId: r.insertId, created: true };
  }

  await query(
    `UPDATE users SET sso_user_id = COALESCE(?, sso_user_id), sso_username = COALESCE(?, sso_username),
       first_name = ?, last_name = ?, email = ?, last_login = NOW() WHERE id = ?`,
    [profile.ssoUserId, profile.ssoUsername, profile.firstName, profile.lastName, profile.email, user.id]
  );
  return { userId: user.id, created: false };
}
