// Beheersysteem (/beheer). ELKE route hier vereist de rol 'beheerder' — server-side.
import { query, one, tx } from '../db.js';
import { config } from '../config.js';
import { requireRole, hashPassword } from '../auth.js';
import { audit } from '../audit.js';
import { sendJson, readJson, badRequest, notFound, forbidden, intParam, HttpError } from '../lib/http.js';
import { toCsv, sendCsv } from '../lib/csv.js';
import { ROLES } from '../access.js';
import { LIST_SELECT, mapListRow, listMaterials } from './materials.js';
import { getMaterialRow, bumpVersion, recordVersion } from '../materials.js';
import { removeStored } from '../uploads.js';

const admin = (req) => requireRole(req, 'beheerder');

// ---------- lijsten (vakken, leerjaren, richtingen, schooljaren, types, tagcategorieën) ----------
const str = (max, required = false) => (v, label) => {
  const s = String(v ?? '').trim();
  if (required && !s) throw badRequest(`${label} is verplicht.`);
  if (s.length > max) throw badRequest(`${label} is te lang.`);
  return s || null;
};
const int = (min, max, nullable = true) => (v, label) => {
  if ((v === null || v === '' || v === undefined) && nullable) return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${label} is ongeldig.`);
  return n;
};
const bool = () => (v) => (v ? 1 : 0);

export const LISTS = {
  subjects: {
    table: 'subjects', label: 'Vak', order: 'name',
    cols: { name: ['Naam', str(120, true)], code: ['Code', str(20)], is_active: ['Actief', bool()] },
    usage: 'SELECT COUNT(*) AS n FROM materials WHERE subject_id = ?',
  },
  grades: {
    table: 'grades', label: 'Leerjaar', order: 'sort_order, name',
    cols: { name: ['Naam', str(60, true)], graad: ['Graad', int(1, 3)], sort_order: ['Volgorde', int(0, 999, false)], is_active: ['Actief', bool()] },
    usage: 'SELECT COUNT(*) AS n FROM materials WHERE grade_id = ?',
  },
  streams: {
    table: 'streams', label: 'Richting', order: 'name',
    cols: { name: ['Naam', str(120, true)], code: ['Code', str(20)], is_active: ['Actief', bool()] },
    usage: 'SELECT COUNT(*) AS n FROM material_streams WHERE stream_id = ?',
  },
  'school-years': {
    table: 'school_years', label: 'Schooljaar', order: 'label DESC',
    cols: {
      label: ['Schooljaar', (v) => {
        const s = String(v ?? '').trim();
        const m = /^(\d{4})-(\d{4})$/.exec(s);
        if (!m || Number(m[2]) !== Number(m[1]) + 1) throw badRequest('Schooljaar moet de vorm 2025-2026 hebben.');
        return s;
      }],
      is_current: ['Huidig', bool()],
      is_active: ['Actief', bool()],
    },
    usage: 'SELECT COUNT(*) AS n FROM materials WHERE school_year_id = ?',
  },
  types: {
    table: 'material_types', label: 'Type', order: 'sort_order, name',
    cols: { name: ['Naam', str(60, true)], sort_order: ['Volgorde', int(0, 999, false)], is_active: ['Actief', bool()] },
    usage: 'SELECT COUNT(*) AS n FROM materials WHERE type_id = ?',
  },
  classes: {
    table: 'classes', label: 'Klas', order: 'sort_order, name',
    cols: {
      name: ['Klas', str(40, true)],
      grade_id: ['Leerjaar', int(1, 1e9)],
      stream_id: ['Richting', int(1, 1e9)],
      sort_order: ['Volgorde', int(0, 999, false)],
      is_active: ['Actief', bool()],
    },
    refs: { grade_id: 'SELECT id, name FROM grades ORDER BY sort_order, name', stream_id: 'SELECT id, name FROM streams ORDER BY name' },
    usage: 'SELECT COUNT(*) AS n FROM material_classes WHERE class_id = ?',
  },
  periods: {
    table: 'periods', label: 'Periode', order: 'sort_order, name',
    cols: { name: ['Naam', str(60, true)], sort_order: ['Volgorde', int(0, 999, false)], is_active: ['Actief', bool()] },
    usage: 'SELECT COUNT(*) AS n FROM materials WHERE period_id = ?',
  },
  'tag-categories': {
    table: 'tag_categories', label: 'Tagcategorie', order: 'sort_order, name',
    cols: { name: ['Naam', str(60, true)], is_managed: ['Beheerde keuzelijst', bool()], sort_order: ['Volgorde', int(0, 999, false)] },
    usage: 'SELECT COUNT(*) AS n FROM tags WHERE category_id = ?',
  },
};

function listDef(kind) {
  const d = LISTS[kind];
  if (!d) throw notFound('Onbekende lijst.');
  return d;
}

function pickCols(def, body, partial) {
  const out = {};
  for (const [col, [label, fn]] of Object.entries(def.cols)) {
    if (partial && !(col in body)) continue;
    out[col] = col === 'is_active' && body[col] === undefined ? 1 : fn(body[col], label);
  }
  return out;
}

async function ensureSingleCurrentYear(q, def, values, id) {
  if (def.table === 'school_years' && values.is_current) {
    await q('UPDATE school_years SET is_current = 0 WHERE id <> ?', [id]);
  }
}

// ---------- materiaalrapporten ----------
async function settingsMap() {
  const rows = await query('SELECT `key`, `value` FROM settings');
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

// "Ontbrekende metadata" = wat nodig is om materiaal terug te vinden: vak, klas, periode, schooljaar, type, bestand.
const MISSING_SQL = `(m.subject_id IS NULL OR m.school_year_id IS NULL OR m.type_id IS NULL OR m.period_id IS NULL
  OR NOT EXISTS (SELECT 1 FROM material_classes x WHERE x.material_id = m.id)
  OR NOT EXISTS (SELECT 1 FROM material_files y WHERE y.material_id = m.id AND y.removed_in_version IS NULL))`;

function missingFields(r) {
  return [
    !r.subject_id && 'vak',
    !Number(r.class_count) && 'klas',
    !r.period_id && 'periode',
    !r.school_year_id && 'schooljaar',
    !r.type_id && 'type',
    !Number(r.file_count) && 'bestanden',
  ].filter(Boolean);
}

async function missingList(actor) {
  const rows = await query(
    `SELECT x.*, m.school_year_id, m.type_id,
            (SELECT COUNT(*) FROM material_classes c WHERE c.material_id = m.id) AS class_count
       FROM (${LIST_SELECT} WHERE m.deleted_at IS NULL AND ${MISSING_SQL}) x JOIN materials m ON m.id = x.id
      ORDER BY x.updated_at DESC LIMIT 500`,
    [actor.id, actor.id]
  );
  return rows.map((r) => ({ ...mapListRow(r), missing: missingFields(r) }));
}

async function unusedList(actor, months) {
  const rows = await query(
    `SELECT x.*, (SELECT MAX(e.at) FROM material_usage_events e WHERE e.material_id = x.id) AS last_activity
       FROM (${LIST_SELECT} WHERE m.deleted_at IS NULL AND m.status <> 'gearchiveerd'
              AND NOT EXISTS (SELECT 1 FROM material_users mu3 WHERE mu3.material_id = m.id)
              AND m.updated_at < (NOW() - INTERVAL ? MONTH)
              AND NOT EXISTS (SELECT 1 FROM material_usage_events e2 WHERE e2.material_id = m.id
                                AND e2.at >= (NOW() - INTERVAL ? MONTH))) x
      ORDER BY x.updated_at ASC LIMIT 500`,
    [actor.id, actor.id, months, months]
  );
  return rows.map((r) => ({ ...mapListRow(r), lastActivity: r.last_activity }));
}

async function duplicatesList() {
  const sameFile = await query(
    `SELECT f.sha256, GROUP_CONCAT(DISTINCT m.id ORDER BY m.id) AS ids, COUNT(DISTINCT m.id) AS n, MIN(f.original_name) AS file
       FROM material_files f JOIN materials m ON m.id = f.material_id
      WHERE f.removed_in_version IS NULL AND m.deleted_at IS NULL
      GROUP BY f.sha256 HAVING n > 1 ORDER BY n DESC LIMIT 200`
  );
  const similar = await query(
    `SELECT m.subject_id, REGEXP_REPLACE(LOWER(m.title), '[^a-z]+', '') AS norm,
            GROUP_CONCAT(m.id ORDER BY m.id) AS ids, COUNT(*) AS n
       FROM materials m WHERE m.deleted_at IS NULL
      GROUP BY m.subject_id, norm HAVING n > 1 AND norm <> '' ORDER BY n DESC LIMIT 200`
  );
  const allIds = [...new Set([...sameFile, ...similar].flatMap((g) => g.ids.split(',').map(Number)))];
  const info = allIds.length
    ? await query(
        `SELECT m.id, m.title, m.status, s.name AS subject, sy.label AS school_year, TRIM(CONCAT(u.first_name,' ',u.last_name)) AS author
           FROM materials m LEFT JOIN subjects s ON s.id = m.subject_id LEFT JOIN school_years sy ON sy.id = m.school_year_id
           LEFT JOIN users u ON u.id = m.author_id WHERE m.id IN (${allIds.map(() => '?').join(',')})`,
        allIds
      )
    : [];
  const byId = Object.fromEntries(info.map((r) => [r.id, r]));
  const expand = (ids) => ids.split(',').map(Number).map((id) => byId[id]).filter(Boolean);
  const groups = [
    ...sameFile.map((g) => ({ reason: `Identiek bestand (${g.file})`, kind: 'bestand', items: expand(g.ids) })),
    ...similar.map((g) => ({ reason: 'Vrijwel dezelfde titel binnen hetzelfde vak', kind: 'titel', items: expand(g.ids) })),
  ];
  // groepen met exact dezelfde leden niet dubbel tonen
  const seen = new Set();
  return groups.filter((g) => {
    const k = g.items.map((i) => i.id).join(',');
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

async function trashList() {
  return query(
    `SELECT m.id, m.title, m.deleted_at, s.name AS subject, TRIM(CONCAT(u.first_name,' ',u.last_name)) AS author,
            TRIM(CONCAT(d.first_name,' ',d.last_name)) AS deleted_by
       FROM materials m LEFT JOIN subjects s ON s.id = m.subject_id LEFT JOIN users u ON u.id = m.author_id
       LEFT JOIN users d ON d.id = m.deleted_by
      WHERE m.deleted_at IS NOT NULL ORDER BY m.deleted_at DESC`
  );
}

export function registerAdminRoutes(router) {
  // ---------- dashboard ----------
  router.get('/api/admin/dashboard', async (req, res) => {
    const actor = await admin(req);
    const s = await settingsMap();
    const months = Number(s.unused_after_months || 24);
    const live = 'm.deleted_at IS NULL';
    const [byStatus, bySubject, byGrade, byYear, byType, users, top, review, missing, trash, unused, recentAudit, totals] = await Promise.all([
      query(`SELECT status, COUNT(*) AS n FROM materials m WHERE ${live} GROUP BY status`),
      query(`SELECT COALESCE(s.name,'(geen vak)') AS label, COUNT(*) AS n FROM materials m LEFT JOIN subjects s ON s.id = m.subject_id WHERE ${live} GROUP BY label ORDER BY n DESC`),
      query(`SELECT COALESCE(g.name,'(geen leerjaar)') AS label, COUNT(*) AS n FROM materials m LEFT JOIN grades g ON g.id = m.grade_id WHERE ${live} GROUP BY label, g.sort_order ORDER BY g.sort_order`),
      query(`SELECT COALESCE(sy.label,'(geen)') AS label, COUNT(*) AS n FROM materials m LEFT JOIN school_years sy ON sy.id = m.school_year_id WHERE ${live} GROUP BY label ORDER BY label DESC`),
      query(`SELECT COALESCE(t.name,'(geen type)') AS label, COUNT(*) AS n FROM materials m LEFT JOIN material_types t ON t.id = m.type_id WHERE ${live} GROUP BY label ORDER BY n DESC`),
      query('SELECT role, COUNT(*) AS n, SUM(last_login >= NOW() - INTERVAL 30 DAY) AS active30 FROM users WHERE is_active = 1 AND is_demo = 0 GROUP BY role'),
      query(`${LIST_SELECT} WHERE ${live} AND m.status <> 'gearchiveerd' ORDER BY active_users DESC, m.download_count DESC LIMIT 8`, [actor.id, actor.id]),
      query(`SELECT COUNT(*) AS n FROM materials m WHERE ${live} AND needs_review = 1 AND status <> 'gearchiveerd'`),
      query(`SELECT COUNT(*) AS n FROM materials m WHERE ${live} AND ${MISSING_SQL}`),
      query('SELECT COUNT(*) AS n FROM materials WHERE deleted_at IS NOT NULL'),
      unusedList(actor, months),
      query('SELECT id, at, actor_name, action, entity, entity_id FROM audit_log ORDER BY id DESC LIMIT 10'),
      query(`SELECT COUNT(*) AS materials, (SELECT COUNT(*) FROM material_files f JOIN materials m2 ON m2.id = f.material_id
               WHERE f.removed_in_version IS NULL AND m2.deleted_at IS NULL) AS files,
               (SELECT COALESCE(SUM(size_bytes),0) FROM material_files) AS bytes,
               (SELECT COUNT(*) FROM material_users) AS in_use_links,
               (SELECT COALESCE(SUM(download_count),0) FROM materials) AS downloads
             FROM materials m WHERE ${live}`),
    ]);
    const n = (rows) => rows.map((r) => ({ label: r.label ?? r.status ?? r.role, value: Number(r.n) }));
    sendJson(res, 200, {
      totals: {
        materials: Number(totals[0].materials),
        files: Number(totals[0].files),
        storageBytes: Number(totals[0].bytes),
        inUseLinks: Number(totals[0].in_use_links),
        downloads: Number(totals[0].downloads),
        needsReview: Number(review[0].n),
        missingMetadata: Number(missing[0].n),
        trash: Number(trash[0].n),
        unused: unused.length,
      },
      byStatus: n(byStatus),
      bySubject: n(bySubject),
      byGrade: n(byGrade),
      bySchoolYear: n(byYear),
      byType: n(byType),
      users: users.map((u) => ({ role: u.role, count: Number(u.n), active30: Number(u.active30 || 0) })),
      topUsed: top.map(mapListRow),
      recentAudit,
      unusedAfterMonths: months,
    });
  });

  // ---------- lijstbeheer ----------
  router.get('/api/admin/lists/:kind', async (req, res, { params }) => {
    await admin(req);
    const def = listDef(params.kind);
    const rows = await query(`SELECT * FROM ${def.table} ORDER BY ${def.order}`);
    for (const r of rows) r.usage = Number((await one(def.usage, [r.id])).n);
    const refs = {};
    for (const [col, sql] of Object.entries(def.refs || {})) refs[col] = await query(sql);
    sendJson(res, 200, { items: rows, columns: Object.fromEntries(Object.entries(def.cols).map(([k, [l]]) => [k, l])), refs });
  });

  router.post('/api/admin/lists/:kind', async (req, res, { params }) => {
    await admin(req);
    const def = listDef(params.kind);
    const values = pickCols(def, await readJson(req), false);
    try {
      const id = await tx(async (q) => {
        const cols = Object.keys(values);
        const r = await q(`INSERT INTO ${def.table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, Object.values(values));
        await ensureSingleCurrentYear(q, def, values, r.insertId);
        return r.insertId;
      });
      await audit(req, 'list.create', params.kind, id, values);
      sendJson(res, 201, { id });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, `${def.label} bestaat al.`);
      throw err;
    }
  });

  router.put('/api/admin/lists/:kind/:id', async (req, res, { params }) => {
    await admin(req);
    const def = listDef(params.kind);
    const id = intParam(params.id);
    const values = pickCols(def, await readJson(req), true);
    if (!Object.keys(values).length) throw badRequest('Niets om aan te passen.');
    try {
      await tx(async (q) => {
        const r = await q(`UPDATE ${def.table} SET ${Object.keys(values).map((c) => `${c} = ?`).join(', ')} WHERE id = ?`, [...Object.values(values), id]);
        if (!r.affectedRows) throw notFound();
        await ensureSingleCurrentYear(q, def, values, id);
      });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, `${def.label} bestaat al.`);
      throw err;
    }
    await audit(req, 'list.update', params.kind, id, values);
    sendJson(res, 200, { ok: true });
  });

  router.delete('/api/admin/lists/:kind/:id', async (req, res, { params }) => {
    await admin(req);
    const def = listDef(params.kind);
    const id = intParam(params.id);
    const used = Number((await one(def.usage, [id])).n);
    if (used) throw new HttpError(409, `${def.label} is nog ${used}× in gebruik. Zet het op inactief in plaats van te verwijderen.`);
    const row = await one(`SELECT * FROM ${def.table} WHERE id = ?`, [id]);
    if (!row) throw notFound();
    await query(`DELETE FROM ${def.table} WHERE id = ?`, [id]);
    await audit(req, 'list.delete', params.kind, id, row);
    sendJson(res, 200, { ok: true });
  });

  // ---------- tags ----------
  router.get('/api/admin/tags', async (req, res) => {
    await admin(req);
    const rows = await query(
      `SELECT tg.id, tg.name, tg.category_id, tc.name AS category, tg.created_at,
              TRIM(CONCAT(u.first_name,' ',u.last_name)) AS created_by, COUNT(mt.material_id) AS uses
         FROM tags tg JOIN tag_categories tc ON tc.id = tg.category_id LEFT JOIN users u ON u.id = tg.created_by
         LEFT JOIN material_tags mt ON mt.tag_id = tg.id GROUP BY tg.id ORDER BY tc.sort_order, tg.name`
    );
    sendJson(res, 200, { items: rows.map((r) => ({ ...r, uses: Number(r.uses) })) });
  });

  router.post('/api/admin/tags', async (req, res) => {
    const actor = await admin(req);
    const b = await readJson(req);
    const name = String(b.name || '').trim().toLowerCase();
    const cat = intParam(b.categoryId, 'categorie');
    if (!name || name.length > 80) throw badRequest('Ongeldige tagnaam.');
    try {
      const r = await query('INSERT INTO tags (category_id, name, created_by) VALUES (?, ?, ?)', [cat, name, actor.id]);
      await audit(req, 'tag.create', 'tag', r.insertId, { name, categoryId: cat });
      sendJson(res, 201, { id: r.insertId });
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Deze tag bestaat al in die categorie.');
      throw err;
    }
  });

  router.put('/api/admin/tags/:id', async (req, res, { params }) => {
    await admin(req);
    const id = intParam(params.id);
    const b = await readJson(req);
    const name = String(b.name || '').trim().toLowerCase();
    const cat = intParam(b.categoryId, 'categorie');
    if (!name || name.length > 80) throw badRequest('Ongeldige tagnaam.');
    try {
      await query('UPDATE tags SET name = ?, category_id = ? WHERE id = ?', [name, cat, id]);
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Er bestaat al een tag met die naam in die categorie. Gebruik "samenvoegen".');
      throw err;
    }
    await audit(req, 'tag.update', 'tag', id, { name, categoryId: cat });
    sendJson(res, 200, { ok: true });
  });

  router.post('/api/admin/tags/:id/merge', async (req, res, { params }) => {
    await admin(req);
    const from = intParam(params.id);
    const into = intParam((await readJson(req)).intoId, 'doeltag');
    if (from === into) throw badRequest('Kies een andere doeltag.');
    const [a, b] = [await one('SELECT * FROM tags WHERE id = ?', [from]), await one('SELECT * FROM tags WHERE id = ?', [into])];
    if (!a || !b) throw notFound('Tag niet gevonden.');
    await tx(async (q) => {
      await q('INSERT IGNORE INTO material_tags (material_id, tag_id) SELECT material_id, ? FROM material_tags WHERE tag_id = ?', [into, from]);
      await q('DELETE FROM tags WHERE id = ?', [from]);
    });
    await audit(req, 'tag.merge', 'tag', into, { from: a.name, into: b.name });
    sendJson(res, 200, { ok: true });
  });

  router.delete('/api/admin/tags/:id', async (req, res, { params }) => {
    await admin(req);
    const id = intParam(params.id);
    const t = await one('SELECT * FROM tags WHERE id = ?', [id]);
    if (!t) throw notFound();
    await query('DELETE FROM tags WHERE id = ?', [id]);
    await audit(req, 'tag.delete', 'tag', id, { name: t.name });
    sendJson(res, 200, { ok: true });
  });

  // ---------- gebruikers & rollen ----------
  router.get('/api/admin/users', async (req, res) => {
    await admin(req);
    const rows = await query(
      `SELECT u.id, u.first_name, u.last_name, u.email, u.username, u.sso_username, u.sso_user_id, u.role, u.is_active, u.is_demo,
              u.last_login, u.created_at,
              (SELECT COUNT(*) FROM materials m WHERE m.author_id = u.id AND m.deleted_at IS NULL) AS authored,
              (SELECT COUNT(*) FROM material_users mu WHERE mu.user_id = u.id) AS in_use,
              (SELECT GROUP_CONCAT(us.subject_id) FROM user_subjects us WHERE us.user_id = u.id) AS subject_ids
         FROM users u ORDER BY u.last_name, u.first_name`
    );
    sendJson(res, 200, {
      items: rows.map((r) => ({
        id: r.id,
        firstName: r.first_name,
        lastName: r.last_name,
        email: r.email,
        login: r.username || r.sso_username,
        authMethod: r.sso_user_id || r.sso_username ? 'smartschool' : 'lokaal',
        role: r.role,
        isActive: Boolean(r.is_active),
        isDemo: Boolean(r.is_demo),
        isSuperAdmin: Boolean(r.sso_user_id && config.superadminSsoIds.includes(String(r.sso_user_id))),
        lastLogin: r.last_login,
        createdAt: r.created_at,
        authored: Number(r.authored),
        inUse: Number(r.in_use),
        subjectIds: r.subject_ids ? r.subject_ids.split(',').map(Number) : [],
      })),
    });
  });

  router.post('/api/admin/users', async (req, res) => {
    await admin(req);
    const b = await readJson(req);
    const role = ROLES.includes(b.role) ? b.role : 'leerkracht';
    const first = String(b.firstName || '').trim().slice(0, 100);
    const last = String(b.lastName || '').trim().slice(0, 100);
    if (!first || !last) throw badRequest('Voornaam en achternaam zijn verplicht.');
    let r;
    try {
      if (b.authMethod === 'lokaal') {
        const username = String(b.username || '').trim().toLowerCase();
        if (!/^[a-z0-9._-]{3,64}$/.test(username)) throw badRequest('Gebruikersnaam: 3-64 tekens (a-z, 0-9, . _ -).');
        if (String(b.password || '').length < 4) throw badRequest('Wachtwoord moet minstens 4 tekens hebben.');
        r = await query('INSERT INTO users (username, password_hash, first_name, last_name, role) VALUES (?, ?, ?, ?, ?)', [
          username, await hashPassword(b.password), first, last, role,
        ]);
      } else {
        // Smartschool-account vooraf aanmaken (bv. om al een rol toe te kennen vóór de eerste aanmelding).
        const ssoUsername = String(b.ssoUsername || '').trim();
        if (!ssoUsername) throw badRequest('Smartschool-gebruikersnaam is verplicht.');
        r = await query('INSERT INTO users (sso_username, first_name, last_name, email, role) VALUES (?, ?, ?, ?, ?)', [
          ssoUsername, first, last, b.email || null, role,
        ]);
      }
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Er bestaat al een gebruiker met die login.');
      throw err;
    }
    await audit(req, 'user.create', 'user', r.insertId, { role, authMethod: b.authMethod || 'smartschool' });
    sendJson(res, 201, { id: r.insertId });
  });

  router.put('/api/admin/users/:id', async (req, res, { params }) => {
    const actor = await admin(req);
    const id = intParam(params.id);
    const b = await readJson(req);
    const u = await one('SELECT * FROM users WHERE id = ?', [id]);
    if (!u) throw notFound();
    if (id === actor.id && ((b.role && b.role !== 'beheerder') || b.isActive === false)) {
      throw forbidden('Je kan je eigen beheerdersrol niet intrekken of je eigen account deactiveren.');
    }
    const changes = {};
    await tx(async (q) => {
      if (b.role !== undefined) {
        if (!ROLES.includes(b.role)) throw badRequest('Ongeldige rol.');
        await q('UPDATE users SET role = ? WHERE id = ?', [b.role, id]);
        changes.role = b.role;
      }
      if (b.isActive !== undefined) {
        await q('UPDATE users SET is_active = ? WHERE id = ?', [b.isActive ? 1 : 0, id]);
        changes.isActive = Boolean(b.isActive);
      }
      if (Array.isArray(b.subjectIds)) {
        const ids = [...new Set(b.subjectIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
        await q('DELETE FROM user_subjects WHERE user_id = ?', [id]);
        for (const s of ids) await q('INSERT INTO user_subjects (user_id, subject_id) VALUES (?, ?)', [id, s]);
        changes.subjectIds = ids;
      }
      if (b.password) {
        if (!u.username) throw badRequest('Enkel lokale accounts hebben een wachtwoord.');
        if (String(b.password).length < 4) throw badRequest('Wachtwoord moet minstens 4 tekens hebben.');
        await q('UPDATE users SET password_hash = ? WHERE id = ?', [await hashPassword(b.password), id]);
        changes.password = 'gewijzigd';
      }
    });
    await audit(req, 'user.update', 'user', id, changes);
    sendJson(res, 200, { ok: true });
  });

  // ---------- materiaaloverzichten ----------
  router.get('/api/admin/materials', async (req, res, { url }) => {
    const actor = await admin(req);
    const view = url.searchParams.get('view') || 'all';
    const s = await settingsMap();
    if (view === 'missing') return sendJson(res, 200, { items: await missingList(actor) });
    if (view === 'unused') return sendJson(res, 200, { items: await unusedList(actor, Number(s.unused_after_months || 24)), months: Number(s.unused_after_months || 24) });
    if (view === 'stale') {
      const months = Number(s.stale_after_months || 36);
      const rows = await query(`${LIST_SELECT} WHERE m.deleted_at IS NULL AND m.status <> 'gearchiveerd' AND m.updated_at < NOW() - INTERVAL ? MONTH ORDER BY m.updated_at LIMIT 500`, [actor.id, actor.id, months]);
      return sendJson(res, 200, { items: rows.map(mapListRow), months });
    }
    if (view === 'review') {
      const rows = await query(`${LIST_SELECT} WHERE m.deleted_at IS NULL AND m.needs_review = 1 AND m.status <> 'gearchiveerd' ORDER BY m.updated_at DESC LIMIT 500`, [actor.id, actor.id]);
      return sendJson(res, 200, { items: rows.map(mapListRow) });
    }
    if (view === 'duplicates') return sendJson(res, 200, { groups: await duplicatesList() });
    if (view === 'trash') return sendJson(res, 200, { items: await trashList() });
    const filters = Object.fromEntries(url.searchParams);
    if (view === 'archived') filters.status = 'gearchiveerd';
    else filters.status = filters.status || 'alle';
    sendJson(res, 200, await listMaterials(actor, filters));
  });

  router.post('/api/admin/materials/bulk', async (req, res) => {
    const actor = await admin(req);
    const { ids, action } = await readJson(req);
    const list = [...new Set((ids || []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);
    if (!list.length) throw badRequest('Geen materiaal geselecteerd.');
    if (!['archive', 'unarchive', 'review'].includes(action)) throw badRequest('Onbekende actie.');
    let done = 0;
    for (const id of list) {
      const m = await one('SELECT * FROM materials WHERE id = ? AND deleted_at IS NULL', [id]);
      if (!m) continue;
      if (action === 'review') {
        await query('UPDATE materials SET needs_review = 0, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?', [actor.id, id]);
      } else {
        const archive = action === 'archive';
        if ((m.status === 'gearchiveerd') === archive) continue;
        await tx(async (q) => {
          await q(`UPDATE materials SET status = ?, archived_at = ${archive ? 'NOW()' : 'NULL'} WHERE id = ?`, [archive ? 'gearchiveerd' : 'gepubliceerd', id]);
          const v = await bumpVersion(q, id);
          await recordVersion(q, id, v, actor.id, archive ? 'Gearchiveerd (beheer)' : 'Hersteld uit archief (beheer)');
        });
      }
      done++;
    }
    await audit(req, `material.bulk.${action}`, 'material', null, { ids: list, done });
    sendJson(res, 200, { done });
  });

  router.post('/api/admin/materials/:id/restore', async (req, res, { params }) => {
    await admin(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!m.deleted_at) throw badRequest('Dit materiaal staat niet in de prullenbak.');
    await query('UPDATE materials SET deleted_at = NULL, deleted_by = NULL WHERE id = ?', [id]);
    await audit(req, 'material.restore', 'material', id, { title: m.title });
    sendJson(res, 200, { ok: true });
  });

  // Definitief verwijderen: enkel vanuit de prullenbak + titel exact overtikken als extra bevestiging.
  router.post('/api/admin/materials/:id/purge', async (req, res, { params }) => {
    await admin(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!m.deleted_at) throw badRequest('Verplaats het materiaal eerst naar de prullenbak.');
    const { confirmTitle } = await readJson(req);
    if (String(confirmTitle || '').trim() !== m.title.trim()) {
      throw badRequest('Bevestiging mislukt: typ de titel exact over om definitief te verwijderen.');
    }
    const files = await query('SELECT stored_path, original_name FROM material_files WHERE material_id = ?', [id]);
    await query('DELETE FROM materials WHERE id = ?', [id]);
    // Een bestand kan (theoretisch) door een ander materiaal hergebruikt worden: enkel wissen als niet meer gerefereerd.
    for (const f of files) {
      const still = await one('SELECT 1 AS x FROM material_files WHERE stored_path = ?', [f.stored_path]);
      if (!still) await removeStored(f.stored_path).catch(() => {});
    }
    await audit(req, 'material.purge', 'material', id, { title: m.title, files: files.map((f) => f.original_name) });
    sendJson(res, 200, { ok: true });
  });

  // ---------- archiefregels / instellingen ----------
  router.get('/api/admin/settings', async (req, res) => {
    await admin(req);
    sendJson(res, 200, await settingsMap());
  });

  router.put('/api/admin/settings', async (req, res) => {
    await admin(req);
    const b = await readJson(req);
    const allowed = { unused_after_months: [3, 120], stale_after_months: [6, 240] };
    const changed = {};
    for (const [k, [min, max]] of Object.entries(allowed)) {
      if (b[k] === undefined) continue;
      const n = Number(b[k]);
      if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${k} moet tussen ${min} en ${max} liggen.`);
      await query('INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)', [k, String(n)]);
      changed[k] = n;
    }
    await audit(req, 'settings.update', 'settings', null, changed);
    sendJson(res, 200, await settingsMap());
  });

  router.post('/api/admin/rules/archive-unused', async (req, res) => {
    const actor = await admin(req);
    const { dryRun = true, ids } = await readJson(req);
    const s = await settingsMap();
    let items = await unusedList(actor, Number(s.unused_after_months || 24));
    items = items.filter((i) => i.status === 'gepubliceerd');
    if (Array.isArray(ids)) items = items.filter((i) => ids.includes(i.id));
    if (dryRun) return sendJson(res, 200, { dryRun: true, items });
    for (const it of items) {
      await tx(async (q) => {
        await q("UPDATE materials SET status = 'gearchiveerd', archived_at = NOW() WHERE id = ?", [it.id]);
        const v = await bumpVersion(q, it.id);
        await recordVersion(q, it.id, v, actor.id, 'Gearchiveerd via archiefregel (lang niet gebruikt)');
      });
    }
    await audit(req, 'rules.archive-unused', 'material', null, { ids: items.map((i) => i.id) });
    sendJson(res, 200, { dryRun: false, archived: items.length });
  });

  // ---------- auditlog ----------
  router.get('/api/admin/audit', async (req, res, { url }) => {
    await admin(req);
    const p = url.searchParams;
    const where = ['1=1'];
    const params = [];
    if (p.get('action')) {
      where.push('action LIKE ?');
      params.push(`${p.get('action').replace(/[%_\\]/g, '\\$&')}%`);
    }
    if (p.get('q')) {
      where.push('(actor_name LIKE ? OR detail LIKE ? OR entity_id = ?)');
      const like = `%${p.get('q').replace(/[%_\\]/g, '\\$&')}%`;
      params.push(like, like, p.get('q'));
    }
    if (p.get('entity')) {
      where.push('entity = ?');
      params.push(p.get('entity'));
      if (p.get('entityId')) {
        where.push('entity_id = ?');
        params.push(p.get('entityId'));
      }
    }
    const page = Math.max(Number(p.get('page')) || 1, 1);
    const rows = await query(`SELECT * FROM audit_log WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT 50 OFFSET ?`, [...params, (page - 1) * 50]);
    const [{ total }] = await query(`SELECT COUNT(*) AS total FROM audit_log WHERE ${where.join(' AND ')}`, params);
    const actions = (await query('SELECT DISTINCT action FROM audit_log ORDER BY action')).map((r) => r.action);
    sendJson(res, 200, { items: rows, total: Number(total), page, actions });
  });

  // ---------- CSV-exports ----------
  router.get('/api/admin/export/:kind', async (req, res, { params }) => {
    const actor = await admin(req);
    const kind = params.kind.replace(/\.csv$/, '');
    const stamp = new Date().toISOString().slice(0, 10);
    const matCols = [
      { label: 'ID', key: 'id' },
      { label: 'Titel', key: 'title' },
      { label: 'Vak', key: 'subject' },
      { label: 'Klassen', get: (r) => r.classes.join(', ') },
      { label: 'Periode', key: 'period' },
      { label: 'Leerjaar', key: 'grade' },
      { label: 'Richtingen', get: (r) => r.streams.join(', ') },
      { label: 'Schooljaar', key: 'schoolYear' },
      { label: 'Type', key: 'type' },
      { label: 'Taal', key: 'language' },
      { label: 'Auteur', key: 'author' },
      { label: 'Status', key: 'status' },
      { label: 'Tags', get: (r) => r.tags.join(', ') },
      { label: 'Actieve gebruikers', key: 'activeUsers' },
      { label: 'Downloads', key: 'downloads' },
      { label: 'Bestanden', key: 'fileCount' },
      { label: 'Ter controle', get: (r) => (r.needsReview ? 'ja' : 'nee') },
      { label: 'Aangemaakt', key: 'createdAt' },
      { label: 'Laatst gewijzigd', key: 'updatedAt' },
    ];
    let csv;
    if (kind === 'materials') {
      const rows = await query(`${LIST_SELECT} WHERE m.deleted_at IS NULL ORDER BY s.name, m.title`, [actor.id, actor.id]);
      csv = toCsv(matCols, rows.map(mapListRow));
    } else if (kind === 'missing') {
      csv = toCsv([...matCols, { label: 'Ontbreekt', get: (r) => r.missing.join(', ') }], await missingList(actor));
    } else if (kind === 'unused') {
      const s = await settingsMap();
      csv = toCsv([...matCols, { label: 'Laatste activiteit', key: 'lastActivity' }], await unusedList(actor, Number(s.unused_after_months || 24)));
    } else if (kind === 'usage') {
      const rows = await query(
        `SELECT m.id, m.title, s.name AS subject, TRIM(CONCAT(u.first_name,' ',u.last_name)) AS user, mu.since
           FROM material_users mu JOIN materials m ON m.id = mu.material_id JOIN users u ON u.id = mu.user_id
           LEFT JOIN subjects s ON s.id = m.subject_id WHERE m.deleted_at IS NULL ORDER BY s.name, m.title, u.last_name`
      );
      csv = toCsv(
        [{ label: 'Materiaal-ID', key: 'id' }, { label: 'Titel', key: 'title' }, { label: 'Vak', key: 'subject' }, { label: 'Leerkracht', key: 'user' }, { label: 'In gebruik sinds', key: 'since' }],
        rows
      );
    } else if (kind === 'subjects') {
      const rows = await query(
        `SELECT s.name, COUNT(m.id) AS total, SUM(m.status='gepubliceerd') AS pub, SUM(m.status='concept') AS concept,
                SUM(m.status='gearchiveerd') AS arch,
                (SELECT COUNT(*) FROM material_users mu JOIN materials m2 ON m2.id = mu.material_id WHERE m2.subject_id = s.id AND m2.deleted_at IS NULL) AS in_use
           FROM subjects s LEFT JOIN materials m ON m.subject_id = s.id AND m.deleted_at IS NULL GROUP BY s.id ORDER BY s.name`
      );
      csv = toCsv(
        [{ label: 'Vak', key: 'name' }, { label: 'Totaal', key: 'total' }, { label: 'Gepubliceerd', get: (r) => r.pub || 0 }, { label: 'Concept', get: (r) => r.concept || 0 }, { label: 'Gearchiveerd', get: (r) => r.arch || 0 }, { label: 'In-gebruik-koppelingen', key: 'in_use' }],
        rows
      );
    } else if (kind === 'audit') {
      const rows = await query('SELECT * FROM audit_log ORDER BY id DESC LIMIT 50000');
      csv = toCsv(
        [{ label: 'Tijdstip (UTC)', key: 'at' }, { label: 'Gebruiker', key: 'actor_name' }, { label: 'Actie', key: 'action' }, { label: 'Object', key: 'entity' }, { label: 'Object-ID', key: 'entity_id' }, { label: 'Details', get: (r) => (r.detail ? JSON.stringify(r.detail) : '') }, { label: 'IP', key: 'ip' }],
        rows
      );
    } else throw notFound('Onbekend rapport.');
    await audit(req, 'export.csv', 'report', kind);
    sendCsv(res, `proefwerkenarchief-${kind}-${stamp}.csv`, csv);
  });
}
