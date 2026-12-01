// Integratietests tegen een echte MariaDB. Draait enkel als TEST_DB_NAME gezet is, bv.:
//   TEST_DB_NAME=proefwerken_test DB_USER=… DB_PASSWORD=… npm test
// LET OP: alle tabellen in TEST_DB_NAME worden gewist.
import './env.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const enabled = Boolean(process.env.TEST_DB_NAME);
if (enabled) process.env.DB_NAME = process.env.TEST_DB_NAME;

let server, base, db, seed;
const jar = {};

async function call(who, method, path, body, { raw, headers = {} } = {}) {
  const h = { 'X-Requested-With': 'proefwerkenarchief', ...headers };
  if (jar[who]) h.Cookie = jar[who];
  let payload = body;
  if (body && !(body instanceof FormData)) {
    h['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const r = await fetch(base + path, { method, headers: h, body: payload, redirect: 'manual' });
  const sc = r.headers.get('set-cookie');
  if (sc && sc.includes('pwa_session=')) jar[who] = sc.match(/pwa_session=[^;]*/)[0];
  if (raw) return r;
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text();
  return { status: r.status, data };
}

const pdf = (t) => new Blob([Buffer.from(`%PDF-1.4\n% ${t}\n`)], { type: 'application/pdf' });
function form(meta, files) {
  const fd = new FormData();
  fd.append('meta', JSON.stringify(meta));
  for (const [name, blob] of files) fd.append('files', blob, name);
  return fd;
}

before(async () => {
  if (!enabled) return;
  db = await import('../server/db.js');
  const conn = await db.getPool().getConnection();
  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  const [tables] = await conn.query('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?', [process.env.TEST_DB_NAME]);
  for (const { t } of tables) await conn.query(`DROP TABLE \`${t}\``);
  await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  conn.release();
  const { migrate } = await import('../server/migrate.js');
  await migrate(() => {});
  seed = await import('../server/seed.js');
  await seed.seedDemo(() => {});
  const { createHandler } = await import('../server/app.js');
  server = http.createServer(createHandler());
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (!enabled) return;
  server?.close();
  await db.closePool();
});

const t = (name, fn) => test(name, { skip: !enabled && 'TEST_DB_NAME niet gezet' }, fn);

t('aanmelden: fout wachtwoord geweigerd, testaccounts werken', async () => {
  assert.equal((await call('x', 'POST', '/api/auth/login', { username: 'leerkracht', password: 'fout' })).status, 401);
  const r = await call('teacher', 'POST', '/api/auth/login', { username: 'leerkracht', password: 'vtiz' });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.role, 'leerkracht');
  const a = await call('admin', 'POST', '/api/auth/login', { username: 'nick', password: 'admin' });
  assert.equal(a.data.user.role, 'beheerder');
});

t('zonder sessie geen toegang tot API of bestanden', async () => {
  assert.equal((await call('anon', 'GET', '/api/materials')).status, 401);
  assert.equal((await call('anon', 'GET', '/api/files/1')).status, 401);
  assert.equal((await call('anon', 'GET', '/api/admin/dashboard')).status, 401);
});

t('CSRF: schrijfactie zonder custom header wordt geweigerd', async () => {
  const r = await fetch(base + '/api/materials/1/favorite', { method: 'POST', headers: { Cookie: jar.teacher } });
  assert.equal(r.status, 403);
});

t('leerkracht heeft geen toegang tot beheer-API of /beheer', async () => {
  for (const p of ['/api/admin/dashboard', '/api/admin/users', '/api/admin/audit', '/api/admin/export/materials.csv']) {
    assert.equal((await call('teacher', 'GET', p)).status, 403, p);
  }
  assert.equal((await call('teacher', 'PUT', '/api/admin/users/2', { role: 'beheerder' })).status, 403);
  const r = await call('teacher', 'GET', '/beheer', undefined, { raw: true });
  assert.equal(r.status, 302);
  assert.match(r.headers.get('location'), /geen-beheerrechten/);
});

t('upload: geldige PDF met metadata, verplichte velden, fout bestandstype', async () => {
  const cls = await db.one("SELECT id, grade_id FROM classes WHERE name = '3EM'");
  const meta = { title: 'Integratietest breuken', subjectId: 1, classIds: [cls.id], periodId: 1, status: 'concept', newTags: ['integratietest'], confirmPrivacy: true };
  const ok = await call('teacher', 'POST', '/api/materials', form(meta, [['toets.pdf', pdf('a')]]));
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  globalThis.conceptId = ok.data.id;
  // standaardwaarden + leerjaar/richting afgeleid uit de klas
  const row = await db.one('SELECT * FROM materials WHERE id = ?', [ok.data.id]);
  assert.equal(row.grade_id, cls.grade_id);
  assert.equal(row.language_code, 'nl');
  assert.ok(row.type_id && row.school_year_id, 'type en schooljaar ingevuld');
  assert.equal(row.period_id, 1);
  const detail = await call('teacher', 'GET', `/api/materials/${ok.data.id}`);
  assert.deepEqual(detail.data.classes, ['3EM']);
  assert.deepEqual(detail.data.streams, ['Elektromechanische technieken']);
  const noClass = await call('teacher', 'POST', '/api/materials', form({ ...meta, classIds: [] }, [['t.pdf', pdf('k')]]));
  assert.equal(noClass.status, 400);
  assert.ok(noClass.data.errors.classIds);

  const noPriv = await call('teacher', 'POST', '/api/materials', form({ ...meta, confirmPrivacy: false }, [['t.pdf', pdf('b')]]));
  assert.equal(noPriv.status, 400);
  const missing = await call('teacher', 'POST', '/api/materials', form({ title: 'x', confirmPrivacy: true }, [['t.pdf', pdf('c')]]));
  assert.equal(missing.status, 400);
  assert.ok(missing.data.errors.subjectId);
  const exe = await call('teacher', 'POST', '/api/materials', form(meta, [['virus.exe', new Blob(['MZ'])]]));
  assert.equal(exe.status, 415);
  const fake = await call('teacher', 'POST', '/api/materials', form(meta, [['nep.pdf', new Blob(['geen pdf'])]]));
  assert.equal(fake.status, 415);
  const big = await call('teacher', 'POST', '/api/materials', form(meta, [['groot.pdf', new Blob([Buffer.concat([Buffer.from('%PDF'), Buffer.alloc(1.2 * 1024 * 1024)])])]]));
  assert.equal(big.status, 413);
  const nofile = await call('teacher', 'POST', '/api/materials', form(meta, []));
  assert.equal(nofile.status, 400);
});

t('concept van een collega is onzichtbaar (ook via directe URL en download)', async () => {
  const other = await db.one("SELECT id FROM users WHERE is_demo = 1 AND role = 'leerkracht' LIMIT 1");
  const { insertId } = await db.query(
    "INSERT INTO materials (title, subject_id, grade_id, school_year_id, type_id, language_code, author_id, status) VALUES ('Geheim concept', 5, 1, 1, 1, 'nl', ?, 'concept')",
    [other.id]
  );
  await db.query("INSERT INTO material_files (material_id, original_name, stored_path, mime, size_bytes, sha256, added_in_version) VALUES (?, 'g.pdf', 'demo/none.pdf', 'application/pdf', 1, REPEAT('a',64), 1)", [insertId]);
  const file = await db.one('SELECT id FROM material_files WHERE material_id = ?', [insertId]);
  assert.equal((await call('teacher', 'GET', `/api/materials/${insertId}`)).status, 404);
  assert.equal((await call('teacher', 'GET', `/api/files/${file.id}`)).status, 404);
  assert.equal((await call('teacher', 'PUT', `/api/materials/${insertId}`, { title: 'gehackt' })).status, 404);
  const list = await call('teacher', 'GET', '/api/materials?q=Geheim&status=alle');
  assert.equal(list.data.total, 0);
  assert.equal((await call('admin', 'GET', `/api/materials/${insertId}`)).status, 200);
});

t('leerkracht mag andermans gepubliceerd materiaal niet aanpassen, archiveren of verwijderen', async () => {
  const m = await db.one("SELECT id FROM materials WHERE status = 'gepubliceerd' AND author_id <> 2 LIMIT 1");
  assert.equal((await call('teacher', 'PUT', `/api/materials/${m.id}`, { title: 'Aangepast!' })).status, 403);
  assert.equal((await call('teacher', 'POST', `/api/materials/${m.id}/archive`, {})).status, 403);
  assert.equal((await call('teacher', 'DELETE', `/api/materials/${m.id}`, { confirm: true })).status, 403);
  assert.equal((await call('teacher', 'POST', `/api/admin/materials/${m.id}/purge`, { confirmTitle: 'x' })).status, 403);
});

t('eigen materiaal aanpassen maakt een nieuwe versie; archiveren mag de auteur niet', async () => {
  const id = globalThis.conceptId;
  const r = await call('teacher', 'PUT', `/api/materials/${id}`, { title: 'Integratietest breuken v2', status: 'gepubliceerd', changeNote: 'titel' });
  assert.equal(r.status, 200);
  assert.equal(r.data.currentVersion, 2);
  assert.equal(r.data.versions[0].note, 'titel');
  assert.equal((await call('teacher', 'PUT', `/api/materials/${id}`, { status: 'gearchiveerd' })).status, 403);
});

t('vakgroepbeheerder: archiveren binnen eigen vak, niet daarbuiten', async () => {
  // An Peeters (demo) beheert Wiskunde + Fysica; maak een lokaal account met dezelfde rechten om aan te melden
  const { hashPassword } = await import('../server/auth.js');
  const { insertId: vgbId } = await db.query("INSERT INTO users (username, password_hash, first_name, last_name, role) VALUES ('vgb', ?, 'Vak', 'Groep', 'vakgroepbeheerder')", [await hashPassword('vgb')]);
  const wis = await db.one("SELECT id FROM subjects WHERE name = 'Wiskunde'");
  await db.query('INSERT INTO user_subjects (user_id, subject_id) VALUES (?, ?)', [vgbId, wis.id]);
  await call('vgb', 'POST', '/api/auth/login', { username: 'vgb', password: 'vgb' });
  const inside = await db.one("SELECT id FROM materials WHERE subject_id = ? AND status = 'gepubliceerd' AND deleted_at IS NULL LIMIT 1", [wis.id]);
  const outside = await db.one("SELECT id FROM materials WHERE subject_id <> ? AND status = 'gepubliceerd' LIMIT 1", [wis.id]);
  assert.equal((await call('vgb', 'POST', `/api/materials/${inside.id}/archive`, { reason: 'test' })).status, 200);
  assert.equal((await call('vgb', 'POST', `/api/materials/${inside.id}/unarchive`, {})).status, 200);
  assert.equal((await call('vgb', 'POST', `/api/materials/${outside.id}/archive`, {})).status, 403);
  assert.equal((await call('vgb', 'PUT', `/api/materials/${inside.id}`, { subjectId: (await db.one("SELECT id FROM subjects WHERE name='Frans'")).id })).status, 403);
  assert.equal((await call('vgb', 'GET', '/api/admin/dashboard')).status, 403);
  const vg = await call('vgb', 'GET', '/api/vakgroep');
  assert.equal(vg.data.subjects.length, 1);
});

t('"Ik gebruik dit nog": aan- en afmelden, zichtbaar op de fiche', async () => {
  const m = await db.one("SELECT id FROM materials WHERE status = 'gepubliceerd' AND deleted_at IS NULL ORDER BY id DESC LIMIT 1");
  await call('teacher', 'DELETE', `/api/materials/${m.id}/in-use`);
  const on = await call('teacher', 'POST', `/api/materials/${m.id}/in-use`);
  assert.equal(on.data.inUseByMe, true);
  const d = await call('teacher', 'GET', `/api/materials/${m.id}`);
  assert.ok(d.data.activeUserList.some((u) => u.name === 'Test Leerkracht'));
  const mine = await call('teacher', 'GET', '/api/materials?usedBy=me&status=alle&pageSize=100');
  assert.ok(mine.data.items.some((x) => x.id === m.id));
  const off = await call('teacher', 'DELETE', `/api/materials/${m.id}/in-use`);
  assert.equal(off.data.inUseByMe, false);
});

t('zoeken en filters', async () => {
  const ohm = await call('teacher', 'GET', '/api/materials?q=ohm');
  assert.ok(ohm.data.total >= 2);
  assert.ok(ohm.data.items.every((m) => /ohm/i.test(m.title + m.tags.join(' '))));
  const ele = await db.one("SELECT id FROM subjects WHERE name = 'Elektriciteit'");
  const y = await db.one("SELECT id FROM school_years WHERE label = '2025-2026'");
  const combo = await call('teacher', 'GET', `/api/materials?subject=${ele.id}&schoolYear=${y.id}`);
  assert.ok(combo.data.total >= 1);
  assert.ok(combo.data.items.every((m) => m.subject === 'Elektriciteit' && m.schoolYear === '2025-2026'));
  const k3 = await db.one("SELECT id FROM classes WHERE name = '3ELE'");
  const byClass = await call('teacher', 'GET', `/api/materials?klas=${k3.id}&pageSize=100`);
  assert.ok(byClass.data.total >= 1);
  assert.ok(byClass.data.items.every((m) => m.classes.includes('3ELE')));
  const tag = await db.one("SELECT id FROM tags WHERE name = 'goniometrie'");
  const tagged = await call('teacher', 'GET', `/api/materials?tag=${tag.id}`);
  assert.ok(tagged.data.items.every((m) => m.tags.includes('goniometrie')));
  const archived = await call('teacher', 'GET', '/api/materials?status=gearchiveerd');
  assert.ok(archived.data.items.every((m) => m.status === 'gearchiveerd'));
  const active = await call('teacher', 'GET', '/api/materials?pageSize=100');
  assert.ok(active.data.items.every((m) => m.status !== 'gearchiveerd'));
  const alpha = await call('teacher', 'GET', '/api/materials?sort=alpha&pageSize=100');
  assert.ok(alpha.data.items[0].title.localeCompare(alpha.data.items.at(-1).title, 'nl') < 0);
  const usage = await call('teacher', 'GET', '/api/materials?sort=usage&pageSize=100');
  const counts = usage.data.items.map((m) => m.activeUsers);
  assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
});

t('download: bevoegde gebruiker krijgt het bestand', async () => {
  const id = globalThis.conceptId;
  const d = await call('teacher', 'GET', `/api/materials/${id}`);
  const r = await call('teacher', 'GET', `/api/files/${d.data.files[0].id}`, undefined, { raw: true });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /attachment/);
  assert.match(await r.text(), /^%PDF/);
});

t('verwijderen → prullenbak → herstellen → definitief wissen met bevestiging; alles in de auditlog', async () => {
  const id = globalThis.conceptId;
  assert.equal((await call('admin', 'DELETE', `/api/materials/${id}`, {})).status, 400, 'bevestiging vereist');
  assert.equal((await call('admin', 'DELETE', `/api/materials/${id}`, { confirm: true })).status, 200);
  assert.equal((await call('teacher', 'GET', `/api/materials/${id}`)).status, 404);
  assert.equal((await call('admin', 'POST', `/api/admin/materials/${id}/restore`)).status, 200);
  assert.equal((await call('teacher', 'GET', `/api/materials/${id}`)).status, 200);
  await call('admin', 'DELETE', `/api/materials/${id}`, { confirm: true });
  assert.equal((await call('admin', 'POST', `/api/admin/materials/${id}/purge`, { confirmTitle: 'fout' })).status, 400);
  assert.equal((await call('admin', 'POST', `/api/admin/materials/${id}/purge`, { confirmTitle: 'Integratietest breuken v2' })).status, 200);
  const audit = await call('admin', 'GET', `/api/admin/audit?entity=material&entityId=${id}`);
  const actions = audit.data.items.map((a) => a.action);
  for (const a of ['material.create', 'material.update', 'material.delete', 'material.restore', 'material.purge']) assert.ok(actions.includes(a), a);
});

t('beheer: dashboard, rapporten en CSV-export', async () => {
  assert.equal((await fetch(base + '/api/health', { method: 'HEAD' })).status, 200, 'HEAD op healthcheck');
  const d = await call('admin', 'GET', '/api/admin/dashboard');
  assert.equal(d.status, 200);
  assert.ok(d.data.totals.materials > 0);
  for (const v of ['missing', 'unused', 'duplicates', 'review', 'trash', 'stale']) {
    assert.equal((await call('admin', 'GET', `/api/admin/materials?view=${v}`)).status, 200, v);
  }
  const dup = await call('admin', 'GET', '/api/admin/materials?view=duplicates');
  assert.ok(dup.data.groups.some((g) => g.kind === 'bestand'));
  const csv = await call('admin', 'GET', '/api/admin/export/materials.csv', undefined, { raw: true });
  assert.match(csv.headers.get('content-type'), /text\/csv/);
  const buf = Buffer.from(await csv.arrayBuffer());
  assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM voor Excel');
  assert.match(buf.subarray(3).toString('utf8'), /^ID;Titel;Vak/);
});

t('beheerder kan eigen beheerdersrol niet intrekken', async () => {
  const me = await call('admin', 'GET', '/api/me');
  assert.equal((await call('admin', 'PUT', `/api/admin/users/${me.data.user.id}`, { role: 'leerkracht' })).status, 403);
});

t('Smartschool OAuth-flow (gesimuleerd platform): state, code-inwisseling, koppeling en weigering leerling', async () => {
  const { config } = await import('../server/config.js');
  Object.assign(config.smartschool, { platform: 'test.smartschool.be', clientId: 'cid', secret: 'geheim', redirect: 'https://app.test/sso/callback' });
  const realFetch = globalThis.fetch;
  let profile = { userID: 'ss-777', name: 'Sofie', surname: 'Smet', username: 'sofie.smet', email: 'sofie@school.be', basisrol: 'leerkracht' };
  const seen = [];
  globalThis.fetch = async (url, opts) => {
    const u = new URL(String(url));
    if (u.host !== 'test.smartschool.be') return realFetch(url, opts);
    seen.push(u.pathname);
    if (u.pathname === '/OAuth/index/token') {
      const b = new URLSearchParams(String(opts.body));
      assert.equal(b.get('client_secret'), 'geheim');
      assert.equal(b.get('grant_type'), 'authorization_code');
      return Response.json(b.get('code') === 'goede-code' ? { access_token: 'tok' } : { error: 'invalid_grant' }, { status: b.get('code') === 'goede-code' ? 200 : 400 });
    }
    if (u.pathname === '/Api/V1/fulluserinfo') return Response.json(profile);
    return new Response('nope', { status: 404 });
  };
  try {
    // 1. config levert authorize-URL + state-cookie
    const r = await fetch(base + '/api/sso/config');
    const { authorizeUrl } = await r.json();
    const state = new URL(authorizeUrl).searchParams.get('state');
    const stateCookie = r.headers.get('set-cookie').match(/pwa_sso_state=[^;]*/)[0];
    // 2. zonder/verkeerde state → geweigerd
    assert.equal((await call('sso', 'POST', '/api/sso/token', { code: 'goede-code', state: 'fout' }, { headers: { Cookie: stateCookie } })).status, 400);
    // 3. correcte flow → account aangemaakt als leerkracht
    const ok = await call('sso', 'POST', '/api/sso/token', { code: 'goede-code', state }, { headers: { Cookie: stateCookie } });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal(ok.data.user.role, 'leerkracht');
    assert.equal(ok.data.user.authMethod, 'smartschool');
    assert.deepEqual(seen, ['/OAuth/index/token', '/Api/V1/fulluserinfo']);
    const row = await db.one("SELECT * FROM users WHERE sso_user_id = 'ss-777'");
    assert.equal(row.sso_username, 'sofie.smet');
    assert.equal((await call('sso', 'GET', '/api/materials')).status, 200);
    // 4. opnieuw aanmelden koppelt aan hetzelfde account (geen duplicaat)
    await call('sso2', 'POST', '/api/sso/token', { code: 'goede-code', state }, { headers: { Cookie: stateCookie } });
    assert.equal((await db.query("SELECT COUNT(*) AS n FROM users WHERE sso_username = 'sofie.smet'"))[0].n, 1);
    // 5. leerling wordt geweigerd
    profile = { ...profile, userID: 'ss-888', username: 'leerling.x', basisrol: 'leerling' };
    assert.equal((await call('sso3', 'POST', '/api/sso/token', { code: 'goede-code', state }, { headers: { Cookie: stateCookie } })).status, 403);
    // 6. ongeldige code
    assert.equal((await call('sso4', 'POST', '/api/sso/token', { code: 'slecht', state }, { headers: { Cookie: stateCookie } })).status, 502);
  } finally {
    globalThis.fetch = realFetch;
  }
});
