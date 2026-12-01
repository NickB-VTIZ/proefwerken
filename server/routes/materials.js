import fs from 'node:fs';
import { query, one, tx } from '../db.js';
import { requireUser } from '../auth.js';
import { audit } from '../audit.js';
import { sendJson, readJson, badRequest, forbidden, notFound, intParam, HttpError } from '../lib/http.js';
import { buildSearch } from '../search.js';
import {
  canViewMaterial,
  canEditMaterial,
  canArchiveMaterial,
  canDeleteMaterial,
  canReviewMaterial,
  canAssignSubject,
  allowedStatuses,
  managesSubject,
  isAdmin,
  permissionsFor,
} from '../access.js';
import {
  validateMeta,
  checkLookups,
  getMaterialRow,
  ensureFreeTags,
  setRelations,
  bumpVersion,
  recordVersion,
  findPii,
  deriveFromClasses,
} from '../materials.js';
import { parseMultipart, discardTemp, storeFile, resolveStored, contentDisposition } from '../uploads.js';

const SEP = '\u001f';

export const LIST_SELECT = `
  SELECT m.id, m.title, m.status, m.created_at, m.updated_at, m.download_count, m.needs_review,
         m.language_code, m.author_id, m.subject_id,
         s.name AS subject, g.name AS grade, g.graad, sy.label AS school_year, t.name AS type,
         m.period_id, pe.name AS period,
         (SELECT GROUP_CONCAT(c.name ORDER BY c.sort_order, c.name SEPARATOR '${SEP}') FROM material_classes mc
            JOIN classes c ON c.id = mc.class_id WHERE mc.material_id = m.id) AS classes,
         TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS author,
         (SELECT COUNT(*) FROM material_users mu WHERE mu.material_id = m.id) AS active_users,
         (SELECT GROUP_CONCAT(tg.name ORDER BY tg.name SEPARATOR '${SEP}') FROM material_tags mt
            JOIN tags tg ON tg.id = mt.tag_id WHERE mt.material_id = m.id) AS tags,
         (SELECT GROUP_CONCAT(st.name ORDER BY st.name SEPARATOR '${SEP}') FROM material_streams ms
            JOIN streams st ON st.id = ms.stream_id WHERE ms.material_id = m.id) AS streams,
         (SELECT COUNT(*) FROM material_files mf WHERE mf.material_id = m.id AND mf.removed_in_version IS NULL) AS file_count,
         EXISTS (SELECT 1 FROM favorites fv WHERE fv.material_id = m.id AND fv.user_id = ?) AS is_favorite,
         EXISTS (SELECT 1 FROM material_users mu2 WHERE mu2.material_id = m.id AND mu2.user_id = ?) AS in_use_by_me
    FROM materials m
    LEFT JOIN subjects s ON s.id = m.subject_id
    LEFT JOIN grades g ON g.id = m.grade_id
    LEFT JOIN school_years sy ON sy.id = m.school_year_id
    LEFT JOIN material_types t ON t.id = m.type_id
    LEFT JOIN periods pe ON pe.id = m.period_id
    LEFT JOIN users u ON u.id = m.author_id`;

export function mapListRow(r) {
  return {
    id: r.id,
    title: r.title,
    status: r.status,
    subject: r.subject,
    subjectId: r.subject_id,
    grade: r.grade,
    graad: r.graad,
    schoolYear: r.school_year,
    type: r.type,
    period: r.period || null,
    periodId: r.period_id || null,
    classes: r.classes ? r.classes.split(SEP) : [],
    language: r.language_code,
    author: r.author || null,
    authorId: r.author_id,
    activeUsers: Number(r.active_users),
    downloads: r.download_count,
    fileCount: Number(r.file_count),
    tags: r.tags ? r.tags.split(SEP) : [],
    streams: r.streams ? r.streams.split(SEP) : [],
    isFavorite: Boolean(r.is_favorite),
    inUseByMe: Boolean(r.in_use_by_me),
    needsReview: Boolean(r.needs_review),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export async function listMaterials(actor, filters) {
  const s = buildSearch(filters, actor);
  const rows = await query(
    `${LIST_SELECT} WHERE ${s.where} ORDER BY ${s.orderBy} LIMIT ? OFFSET ?`,
    [actor.id, actor.id, ...s.params, s.limit, s.offset]
  );
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM materials m WHERE ${s.where}`, s.params);
  return { items: rows.map(mapListRow), total: Number(total), page: s.page, pageSize: s.pageSize };
}

async function loadDetail(actor, id) {
  const m = await getMaterialRow(id);
  if (!canViewMaterial(actor, m)) throw notFound('Materiaal niet gevonden.'); // geen info lekken
  const [row] = await query(`${LIST_SELECT} WHERE m.id = ?`, [actor.id, actor.id, id]);
  const base = mapListRow(row);
  const streams = await query(
    'SELECT st.id, st.name FROM material_streams ms JOIN streams st ON st.id = ms.stream_id WHERE ms.material_id = ? ORDER BY st.name',
    [id]
  );
  const classList = await query(
    'SELECT c.id, c.name FROM material_classes mc JOIN classes c ON c.id = mc.class_id WHERE mc.material_id = ? ORDER BY c.sort_order, c.name',
    [id]
  );
  const tags = await query(
    `SELECT tg.id, tg.name, tc.name AS category, tc.id AS category_id FROM material_tags mt
       JOIN tags tg ON tg.id = mt.tag_id JOIN tag_categories tc ON tc.id = tg.category_id
      WHERE mt.material_id = ? ORDER BY tc.sort_order, tg.name`,
    [id]
  );
  const files = await query(
    `SELECT f.id, f.original_name, f.mime, f.size_bytes, f.added_in_version, f.removed_in_version, f.created_at,
            TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS uploaded_by
       FROM material_files f LEFT JOIN users u ON u.id = f.uploaded_by
      WHERE f.material_id = ? ORDER BY f.id`,
    [id]
  );
  const users = await query(
    `SELECT u.id, TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS name, mu.since
       FROM material_users mu JOIN users u ON u.id = mu.user_id WHERE mu.material_id = ? ORDER BY u.last_name, u.first_name`,
    [id]
  );
  const versions = await query(
    `SELECT v.version_no, v.change_note, v.created_at, v.snapshot, TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS changed_by
       FROM material_versions v LEFT JOIN users u ON u.id = v.changed_by
      WHERE v.material_id = ? ORDER BY v.version_no DESC`,
    [id]
  );
  const comments = await query(
    `SELECT c.id, c.body, c.created_at, c.user_id, TRIM(CONCAT(u.first_name, ' ', u.last_name)) AS author
       FROM material_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.material_id = ? ORDER BY c.created_at`,
    [id]
  );
  const reviewer = m.reviewed_by
    ? await one("SELECT TRIM(CONCAT(first_name, ' ', last_name)) AS name FROM users WHERE id = ?", [m.reviewed_by])
    : null;
  const mapFile = (f) => ({
    id: f.id,
    name: f.original_name,
    mime: f.mime,
    size: Number(f.size_bytes),
    addedInVersion: f.added_in_version,
    removedInVersion: f.removed_in_version,
    uploadedBy: f.uploaded_by,
    createdAt: f.created_at,
  });
  const canManage = managesSubject(actor, m.subject_id);
  return {
    ...base,
    description: m.description,
    usageTips: m.usage_tips,
    subjectId: m.subject_id,
    gradeId: m.grade_id,
    schoolYearId: m.school_year_id,
    typeId: m.type_id,
    currentVersion: m.current_version,
    archivedAt: m.archived_at,
    deletedAt: m.deleted_at,
    reviewedAt: m.reviewed_at,
    reviewedBy: reviewer?.name || null,
    streamList: streams,
    classList,
    tagList: tags.map((t) => ({ id: t.id, name: t.name, category: t.category, categoryId: t.category_id })),
    files: files.filter((f) => f.removed_in_version == null).map(mapFile),
    previousFiles: files.filter((f) => f.removed_in_version != null).map(mapFile),
    activeUserList: users.map((u) => ({ id: u.id, name: u.name, since: u.since })),
    versions: versions.map((v) => ({
      version: v.version_no,
      note: v.change_note,
      changedBy: v.changed_by,
      createdAt: v.created_at,
      snapshot: typeof v.snapshot === 'string' ? JSON.parse(v.snapshot) : v.snapshot,
    })),
    comments: comments.map((c) => ({
      id: c.id,
      body: c.body,
      author: c.author,
      createdAt: c.created_at,
      canDelete: c.user_id === actor.id || canManage,
    })),
    permissions: permissionsFor(actor, m),
  };
}

function parseMeta(fields) {
  try {
    return JSON.parse(fields.meta || '{}');
  } catch {
    throw badRequest('Ongeldige metadata.');
  }
}

async function insertFiles(q, materialId, files, version, userId) {
  for (const f of files) {
    const rel = await storeFile(f);
    f.storedPath = rel;
    await q(
      `INSERT INTO material_files (material_id, original_name, stored_path, mime, size_bytes, sha256, added_in_version, uploaded_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [materialId, f.originalName, rel, f.mime, f.size, f.sha256, version, userId]
    );
  }
}

async function duplicateWarnings(files, excludeMaterialId = 0) {
  if (!files.length) return [];
  const rows = await query(
    `SELECT DISTINCT f.sha256, m.id, m.title FROM material_files f JOIN materials m ON m.id = f.material_id
      WHERE f.removed_in_version IS NULL AND m.deleted_at IS NULL AND m.id <> ?
        AND f.sha256 IN (${files.map(() => '?').join(',')})`,
    [excludeMaterialId, ...files.map((f) => f.sha256)]
  );
  return rows.map((r) => ({ materialId: r.id, title: r.title, file: files.find((f) => f.sha256 === r.sha256)?.originalName }));
}

export function registerMaterialRoutes(router) {
  // ---- zoeken / lijst ----
  router.get('/api/materials', async (req, res, { url }) => {
    const actor = await requireUser(req);
    sendJson(res, 200, await listMaterials(actor, Object.fromEntries(url.searchParams)));
  });

  router.get('/api/home', async (req, res) => {
    const actor = await requireUser(req);
    const [recent, popular, favorites, mine, inUse] = await Promise.all([
      listMaterials(actor, { sort: 'recent', pageSize: 6, status: 'gepubliceerd' }),
      listMaterials(actor, { sort: 'usage', pageSize: 6, status: 'gepubliceerd' }),
      listMaterials(actor, { favorites: '1', pageSize: 6, status: 'alle' }),
      listMaterials(actor, { mine: '1', pageSize: 6, status: 'alle' }),
      listMaterials(actor, { usedBy: 'me', pageSize: 6, status: 'alle' }),
    ]);
    sendJson(res, 200, {
      recent: recent.items,
      popular: popular.items.filter((m) => m.activeUsers > 0),
      favorites: favorites.items,
      favoritesTotal: favorites.total,
      mine: mine.items,
      mineTotal: mine.total,
      inUse: inUse.items,
      inUseTotal: inUse.total,
    });
  });

  // ---- detail ----
  router.get('/api/materials/:id', async (req, res, { params }) => {
    const actor = await requireUser(req);
    sendJson(res, 200, await loadDetail(actor, intParam(params.id)));
  });

  // ---- nieuw materiaal (multipart: meta + bestanden) ----
  router.post('/api/materials', async (req, res) => {
    const actor = await requireUser(req);
    const { fields, files } = await parseMultipart(req);
    try {
      const meta = parseMeta(fields);
      if (meta.confirmPrivacy !== true) {
        throw badRequest('Bevestig dat de documenten geen (niet-geanonimiseerde) persoonsgegevens bevatten.', {
          errors: { confirmPrivacy: 'Verplicht' },
        });
      }
      const { ok, errors, value } = validateMeta(meta);
      if (!files.length) errors.files = 'Voeg minstens één bestand toe.';
      if (!ok || errors.files) throw badRequest('Controleer de ingevulde gegevens.', { errors });
      if (!allowedStatuses(actor, null).includes(value.status)) throw forbidden('Deze status mag je niet instellen.');
      await checkLookups(value);
      await deriveFromClasses(value, { isNew: true });
      const dupes = await duplicateWarnings(files);

      const id = await tx(async (q) => {
        const r = await q(
          `INSERT INTO materials (title, description, usage_tips, subject_id, grade_id, school_year_id, period_id, type_id,
                                  language_code, author_id, status, needs_review, current_version)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
          [value.title, value.description, value.usageTips, value.subjectId, value.gradeId, value.schoolYearId,
            value.periodId ?? null, value.typeId, value.languageCode, actor.id, value.status]
        );
        const newTagIds = await ensureFreeTags(q, value.newTags, actor.id);
        await setRelations(q, r.insertId, {
          classIds: value.classIds,
          streamIds: value.streamIds,
          tagIds: [...value.tagIds, ...newTagIds],
        });
        await insertFiles(q, r.insertId, files, 1, actor.id);
        if (meta.alsoInUse) await q('INSERT IGNORE INTO material_users (material_id, user_id) VALUES (?, ?)', [r.insertId, actor.id]);
        await recordVersion(q, r.insertId, 1, actor.id, 'Eerste versie');
        return r.insertId;
      });
      await audit(req, 'material.create', 'material', id, { title: value.title, files: files.length });
      sendJson(res, 201, { id, duplicates: dupes });
    } catch (err) {
      await discardTemp(files.filter((f) => !f.storedPath));
      throw err;
    }
  });

  // ---- metadata bewerken ----
  router.put('/api/materials/:id', async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    if (!canEditMaterial(actor, m)) throw forbidden('Je mag dit materiaal niet aanpassen.');
    const body = await readJson(req);
    const { ok, errors, value } = validateMeta(body, { partial: true });
    if (!ok) throw badRequest('Controleer de ingevulde gegevens.', { errors });
    if (value.subjectId !== undefined && value.subjectId !== m.subject_id && !canAssignSubject(actor, m, value.subjectId)) {
      throw forbidden('Je mag dit materiaal enkel naar een vak verplaatsen dat jij beheert.');
    }
    if (value.status && value.status !== m.status && !allowedStatuses(actor, m).includes(value.status)) {
      throw forbidden('Deze status mag je niet instellen.');
    }
    await checkLookups(value);
    await deriveFromClasses(value);

    const version = await tx(async (q) => {
      const sets = [];
      const p = [];
      const map = {
        title: 'title', description: 'description', usageTips: 'usage_tips', subjectId: 'subject_id',
        gradeId: 'grade_id', schoolYearId: 'school_year_id', periodId: 'period_id', typeId: 'type_id',
        languageCode: 'language_code', status: 'status',
      };
      for (const [k, col] of Object.entries(map)) {
        if (value[k] !== undefined) {
          sets.push(`${col} = ?`);
          p.push(value[k]);
        }
      }
      if (value.status === 'gearchiveerd' && m.status !== 'gearchiveerd') sets.push('archived_at = NOW()');
      if (value.status && value.status !== 'gearchiveerd') sets.push('archived_at = NULL');
      // Wijziging door de auteur zelf → opnieuw ter controle; door een vakgroepbeheerder → gecontroleerd.
      if (managesSubject(actor, value.subjectId ?? m.subject_id)) {
        sets.push('needs_review = 0, reviewed_by = ?, reviewed_at = NOW()');
        p.push(actor.id);
      } else sets.push('needs_review = 1');
      if (sets.length) await q(`UPDATE materials SET ${sets.join(', ')} WHERE id = ?`, [...p, id]);
      const newTagIds = value.newTags ? await ensureFreeTags(q, value.newTags, actor.id) : [];
      await setRelations(q, id, {
        classIds: value.classIds,
        streamIds: value.streamIds,
        tagIds: value.tagIds ? [...value.tagIds, ...newTagIds] : undefined,
      });
      if (!value.tagIds && newTagIds.length) {
        for (const t of newTagIds) await q('INSERT IGNORE INTO material_tags (material_id, tag_id) VALUES (?, ?)', [id, t]);
      }
      const v = await bumpVersion(q, id);
      await recordVersion(q, id, v, actor.id, body.changeNote || 'Metadata aangepast');
      return v;
    });
    await audit(req, 'material.update', 'material', id, { version, fields: Object.keys(value) });
    sendJson(res, 200, await loadDetail(actor, id));
  });

  // ---- bestanden toevoegen (nieuwe versie) ----
  router.post('/api/materials/:id/files', async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    if (!canEditMaterial(actor, m)) throw forbidden('Je mag dit materiaal niet aanpassen.');
    const { fields, files } = await parseMultipart(req);
    try {
      if (!files.length) throw badRequest('Geen bestanden ontvangen.');
      if (fields.confirmPrivacy !== 'true') {
        throw badRequest('Bevestig dat de documenten geen (niet-geanonimiseerde) persoonsgegevens bevatten.');
      }
      const replaceIds = String(fields.replaceFileIds || '')
        .split(',')
        .map(Number)
        .filter((n) => Number.isInteger(n) && n > 0);
      const dupes = await duplicateWarnings(files, id);
      const version = await tx(async (q) => {
        const v = await bumpVersion(q, id);
        await insertFiles(q, id, files, v, actor.id);
        if (replaceIds.length) {
          await q(
            `UPDATE material_files SET removed_in_version = ? WHERE material_id = ? AND removed_in_version IS NULL
               AND id IN (${replaceIds.map(() => '?').join(',')})`,
            [v, id, ...replaceIds]
          );
        }
        if (!managesSubject(actor, m.subject_id)) await q('UPDATE materials SET needs_review = 1 WHERE id = ?', [id]);
        const note = String(fields.changeNote || '').trim() || `${files.length} bestand(en) toegevoegd`;
        await recordVersion(q, id, v, actor.id, note);
        return v;
      });
      await audit(req, 'material.files.add', 'material', id, {
        version,
        files: files.map((f) => f.originalName),
        replaced: replaceIds,
      });
      sendJson(res, 201, { version, duplicates: dupes });
    } catch (err) {
      await discardTemp(files.filter((f) => !f.storedPath));
      throw err;
    }
  });

  // ---- bestand uit de huidige versie halen (blijft in de historiek) ----
  router.delete('/api/materials/:id/files/:fileId', async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const fileId = intParam(params.fileId, 'bestand');
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    if (!canEditMaterial(actor, m)) throw forbidden('Je mag dit materiaal niet aanpassen.');
    const f = await one('SELECT * FROM material_files WHERE id = ? AND material_id = ? AND removed_in_version IS NULL', [fileId, id]);
    if (!f) throw notFound('Bestand niet gevonden.');
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM material_files WHERE material_id = ? AND removed_in_version IS NULL', [id]);
    if (Number(n) <= 1) throw badRequest('Een materiaal moet minstens één bestand hebben. Voeg eerst een vervangend bestand toe.');
    const version = await tx(async (q) => {
      const v = await bumpVersion(q, id);
      await q('UPDATE material_files SET removed_in_version = ? WHERE id = ?', [v, fileId]);
      await recordVersion(q, id, v, actor.id, `Bestand "${f.original_name}" verwijderd uit huidige versie`);
      return v;
    });
    await audit(req, 'material.files.remove', 'material', id, { version, file: f.original_name });
    sendJson(res, 200, { version });
  });

  // ---- downloaden ----
  router.get('/api/files/:fileId', async (req, res, { params, url }) => {
    const actor = await requireUser(req);
    const f = await one('SELECT * FROM material_files WHERE id = ?', [intParam(params.fileId, 'bestand')]);
    if (!f) throw notFound('Bestand niet gevonden.');
    const m = await getMaterialRow(f.material_id);
    if (!canViewMaterial(actor, m)) throw notFound('Bestand niet gevonden.');
    const abs = resolveStored(f.stored_path);
    let stat;
    try {
      stat = await fs.promises.stat(abs);
    } catch {
      throw new HttpError(410, 'Het bestand ontbreekt op de server. Contacteer de beheerder.');
    }
    const inline = url.searchParams.get('inline') === '1' && f.mime === 'application/pdf';
    if (!inline) {
      await query('UPDATE materials SET download_count = download_count + 1 WHERE id = ?', [m.id]);
      await query("INSERT INTO material_usage_events (material_id, user_id, event) VALUES (?, ?, 'download')", [m.id, actor.id]);
    }
    res.writeHead(200, {
      'Content-Type': f.mime,
      'Content-Length': stat.size,
      'Content-Disposition': contentDisposition(f.original_name, inline),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    fs.createReadStream(abs).pipe(res);
  });

  // ---- "Ik gebruik dit nog" ----
  const inUse = (add) => async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    if (add) {
      if (m.status === 'gearchiveerd') throw badRequest('Gearchiveerd materiaal kan je niet als "in gebruik" markeren. Vraag je vakgroepbeheerder om het te herstellen.');
      const r = await query('INSERT IGNORE INTO material_users (material_id, user_id) VALUES (?, ?)', [id, actor.id]);
      if (r.affectedRows) await query("INSERT INTO material_usage_events (material_id, user_id, event) VALUES (?, ?, 'in_gebruik')", [id, actor.id]);
    } else {
      const r = await query('DELETE FROM material_users WHERE material_id = ? AND user_id = ?', [id, actor.id]);
      if (r.affectedRows) await query("INSERT INTO material_usage_events (material_id, user_id, event) VALUES (?, ?, 'niet_meer')", [id, actor.id]);
    }
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM material_users WHERE material_id = ?', [id]);
    sendJson(res, 200, { inUseByMe: add, activeUsers: Number(n) });
  };
  router.post('/api/materials/:id/in-use', inUse(true));
  router.delete('/api/materials/:id/in-use', inUse(false));

  // ---- favorieten ----
  const fav = (add) => async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    if (add) await query('INSERT IGNORE INTO favorites (user_id, material_id) VALUES (?, ?)', [actor.id, id]);
    else await query('DELETE FROM favorites WHERE user_id = ? AND material_id = ?', [actor.id, id]);
    sendJson(res, 200, { isFavorite: add });
  };
  router.post('/api/materials/:id/favorite', fav(true));
  router.delete('/api/materials/:id/favorite', fav(false));

  // ---- opmerkingen / gebruikstips ----
  router.post('/api/materials/:id/comments', async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    const { body } = await readJson(req);
    const text = String(body || '').trim();
    if (text.length < 2 || text.length > 2000) throw badRequest('Opmerking moet tussen 2 en 2000 tekens zijn.');
    if (findPii(text)) throw badRequest('Je opmerking bevat vermoedelijk persoonsgegevens.');
    const r = await query('INSERT INTO material_comments (material_id, user_id, body) VALUES (?, ?, ?)', [id, actor.id, text]);
    sendJson(res, 201, { id: r.insertId });
  });

  router.delete('/api/comments/:id', async (req, res, { params }) => {
    const actor = await requireUser(req);
    const c = await one('SELECT * FROM material_comments WHERE id = ?', [intParam(params.id)]);
    if (!c) throw notFound();
    const m = await getMaterialRow(c.material_id);
    if (!canViewMaterial(actor, m)) throw notFound();
    if (c.user_id !== actor.id && !managesSubject(actor, m.subject_id)) throw forbidden();
    await query('DELETE FROM material_comments WHERE id = ?', [c.id]);
    if (c.user_id !== actor.id) await audit(req, 'comment.delete', 'material', m.id, { commentId: c.id });
    sendJson(res, 200, { ok: true });
  });

  // ---- vakgroepacties: archiveren, herstellen, controleren, verwijderen ----
  const statusAction = (action) => async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    const body = await readJson(req);
    if (action === 'archive' || action === 'unarchive') {
      if (!canArchiveMaterial(actor, m)) throw forbidden('Enkel de vakgroepbeheerder of beheerder kan archiveren.');
      const to = action === 'archive' ? 'gearchiveerd' : 'gepubliceerd';
      await tx(async (q) => {
        await q(`UPDATE materials SET status = ?, archived_at = ${action === 'archive' ? 'NOW()' : 'NULL'} WHERE id = ?`, [to, id]);
        const v = await bumpVersion(q, id);
        await recordVersion(q, id, v, actor.id, body.reason || (action === 'archive' ? 'Gearchiveerd' : 'Hersteld uit archief'));
      });
      await audit(req, `material.${action}`, 'material', id, { title: m.title, reason: body.reason || null });
    } else if (action === 'review') {
      if (!canReviewMaterial(actor, m)) throw forbidden();
      await query('UPDATE materials SET needs_review = 0, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?', [actor.id, id]);
      await audit(req, 'material.review', 'material', id, { title: m.title });
    }
    sendJson(res, 200, await loadDetail(actor, id));
  };
  router.post('/api/materials/:id/archive', statusAction('archive'));
  router.post('/api/materials/:id/unarchive', statusAction('unarchive'));
  router.post('/api/materials/:id/review', statusAction('review'));

  // Verwijderen = naar de prullenbak (herstelbaar door beheerder). Definitief wissen enkel in /beheer.
  router.delete('/api/materials/:id', async (req, res, { params }) => {
    const actor = await requireUser(req);
    const id = intParam(params.id);
    const m = await getMaterialRow(id);
    if (!canViewMaterial(actor, m)) throw notFound();
    if (!canDeleteMaterial(actor, m)) throw forbidden('Enkel de vakgroepbeheerder of beheerder kan verwijderen.');
    const body = await readJson(req);
    if (body.confirm !== true) throw badRequest('Bevestiging vereist.');
    await query('UPDATE materials SET deleted_at = NOW(), deleted_by = ? WHERE id = ?', [actor.id, id]);
    await audit(req, 'material.delete', 'material', id, { title: m.title, reason: body.reason || null });
    sendJson(res, 200, { ok: true });
  });

  // ---- vakgroep-overzicht ----
  router.get('/api/vakgroep', async (req, res) => {
    const actor = await requireUser(req);
    if (!['vakgroepbeheerder', 'beheerder'].includes(actor.role)) throw forbidden();
    const subjects = isAdmin(actor)
      ? await query('SELECT id, name FROM subjects WHERE is_active = 1 ORDER BY name')
      : actor.subjectIds.length
        ? await query(`SELECT id, name FROM subjects WHERE id IN (${actor.subjectIds.map(() => '?').join(',')}) ORDER BY name`, actor.subjectIds)
        : [];
    if (!subjects.length) return sendJson(res, 200, { subjects: [], review: [], concepts: [], missing: [] });
    const ids = subjects.map((s) => s.id);
    const inSubj = `m.subject_id IN (${ids.map(() => '?').join(',')}) AND m.deleted_at IS NULL`;
    const review = await query(`${LIST_SELECT} WHERE ${inSubj} AND m.needs_review = 1 AND m.status <> 'gearchiveerd' ORDER BY m.updated_at DESC LIMIT 100`, [actor.id, actor.id, ...ids]);
    const concepts = await query(`${LIST_SELECT} WHERE ${inSubj} AND m.status = 'concept' ORDER BY m.updated_at DESC LIMIT 100`, [actor.id, actor.id, ...ids]);
    const missing = await query(
      `${LIST_SELECT} WHERE ${inSubj} AND (m.school_year_id IS NULL OR m.type_id IS NULL OR m.period_id IS NULL
         OR NOT EXISTS (SELECT 1 FROM material_classes x WHERE x.material_id = m.id)) ORDER BY m.updated_at DESC LIMIT 100`,
      [actor.id, actor.id, ...ids]
    );
    const counts = await query(
      `SELECT m.subject_id, m.status, COUNT(*) AS n FROM materials m WHERE ${inSubj} GROUP BY m.subject_id, m.status`,
      ids
    );
    sendJson(res, 200, {
      subjects: subjects.map((s) => ({
        ...s,
        counts: Object.fromEntries(counts.filter((c) => c.subject_id === s.id).map((c) => [c.status, Number(c.n)])),
      })),
      review: review.map(mapListRow),
      concepts: concepts.map(mapListRow),
      missing: missing.map(mapListRow),
    });
  });
}
