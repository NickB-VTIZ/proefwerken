import './env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { issueToken, verifyToken, hashPassword, verifyPassword, isSuperAdminRow } from '../server/auth.js';
import { normalizeProfile, basisrolAllowed, buildAuthorizeUrl } from '../server/sso.js';
import { config } from '../server/config.js';
import { rateLimit, resetRateLimits } from '../server/lib/rate-limit.js';

test('token: geldig, ondertekend en met vervaldatum (ICT-paspoortformaat userId.expires.sig)', () => {
  const t = issueToken(42);
  assert.equal(t.split('.').length, 3);
  assert.equal(verifyToken(t).userId, 42);
});

test('token: gemanipuleerd of verlopen wordt geweigerd', () => {
  const t = issueToken(42);
  const [, exp, sig] = t.split('.');
  assert.equal(verifyToken(`1.${exp}.${sig}`), null, 'ander userId');
  assert.equal(verifyToken(t.slice(0, -2) + 'xx'), null, 'andere handtekening');
  assert.equal(verifyToken(issueToken(42, Date.now() - 13 * 3600 * 1000)), null, 'verlopen');
  assert.equal(verifyToken('onzin'), null);
  assert.equal(verifyToken(undefined), null);
});

test('wachtwoorden: scrypt-hash, correct en fout wachtwoord', async () => {
  const h = await hashPassword('vtiz');
  assert.match(h, /^scrypt\$/);
  assert.equal(await verifyPassword('vtiz', h), true);
  assert.equal(await verifyPassword('VTIZ', h), false);
  assert.equal(await verifyPassword('vtiz', null), false);
});

test('superadmin enkel via Smartschool-ID uit SUPERADMIN_SSO_IDS, nooit op naam', () => {
  assert.equal(isSuperAdminRow({ sso_user_id: 'ss-super-1' }), true);
  assert.equal(isSuperAdminRow({ sso_user_id: 'x', username: 'nick' }), false);
});

test('Smartschool-profiel wordt geminimaliseerd', () => {
  const p = normalizeProfile({ userID: 123, name: 'An', surname: 'Peeters', username: 'an.peeters', email: 'a@x.be', basisrol: 'Leerkracht', sex: 'v', birthday: '1980-01-01' });
  assert.deepEqual(Object.keys(p).sort(), ['basisrol', 'email', 'firstName', 'lastName', 'platform', 'ssoUserId', 'ssoUsername']);
  assert.equal(p.ssoUserId, '123');
});

test('leerlingen en ouders kunnen niet aanmelden', () => {
  assert.equal(basisrolAllowed('leerkracht'), true);
  assert.equal(basisrolAllowed('directie'), true);
  assert.equal(basisrolAllowed('leerling'), false);
  assert.equal(basisrolAllowed('Ouder'), false);
});

test('authorize-URL bevat client_id, redirect_uri en state', () => {
  Object.assign(config.smartschool, { platform: 'school.smartschool.be', clientId: 'cid', secret: 's', redirect: 'https://app/sso/callback' });
  const u = new URL(buildAuthorizeUrl('abc'));
  assert.equal(u.host, 'school.smartschool.be');
  assert.equal(u.pathname, '/OAuth');
  assert.equal(u.searchParams.get('client_id'), 'cid');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://app/sso/callback');
  assert.equal(u.searchParams.get('state'), 'abc');
  assert.equal(u.searchParams.get('response_type'), 'code');
});

test('rate limiting', () => {
  resetRateLimits();
  for (let i = 0; i < 3; i++) assert.equal(rateLimit('k', 3, 1000).ok, true);
  assert.equal(rateLimit('k', 3, 1000).ok, false);
});
