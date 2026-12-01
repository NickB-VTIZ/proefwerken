// Domeinlogica rond materiaal: validatie, laden, versies en tags.
import { query, one } from './db.js';
import { badRequest, notFound } from './lib/http.js';

export const STATUSES = ['concept', 'gepubliceerd', 'gearchiveerd'];
export const REQUIRED_FIELDS = {
  title: 'Titel',
  subjectId: 'Vak',
  gradeId: 'Leerjaar',
  schoolYearId: 'Schooljaar',
  typeId: 'Type materiaal',
  languageCode: 'Taal',
};

// Eenvoudige controle op persoonsgegevens in metadata (e-mailadressen, rijksregisternummers).
const PII_PATTERNS = [
  { re: /[\w.+-]+@[\w-]+\.[\w.-]+/, label: 'een e-mailadres' },
  { re: /\b\d{2}[.\s]?\d{2}[.\s]?\d{2}[-\s.]?\d{3}[.\s]?\d{2}\b/, label: 'een rijksregisternummer' },
];

export function findPii(text) {
  for (const p of PII_PATTERNS) if (p.re.test(String(text || ''))) return p.label;
  return null;
}

const toId = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : NaN;
};

/**
 * Valideert en normaliseert metadata uit de client.
 * @param {object} input
 * @param {{ partial?: boolean }} opts  partial: enkel meegegeven velden controleren (bewerken)
 */
export function validateMeta(input, { partial = false } = {}) {
  const errors = {};
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);

  if (!partial || has('title')) {
    const t = String(input.title ?? '').trim().replace(/\s+/g, ' ');
    if (t.length < 3) errors.title = 'Titel is verplicht (minstens 3 tekens).';
    else if (t.length > 200) errors.title = 'Titel mag maximaal 200 tekens zijn.';
    out.title = t;
  }
  for (const k of ['description', 'usageTips']) {
    if (!partial || has(k)) {
      const v = String(input[k] ?? '').trim();
      if (v.length > 5000) errors[k] = 'Maximaal 5000 tekens.';
      out[k] = v || null;
    }
  }
  for (const k of ['subjectId', 'gradeId', 'schoolYearId', 'typeId']) {
    if (!partial || has(k)) {
      const id = toId(input[k]);
      if (Number.isNaN(id)) errors[k] = 'Ongeldige keuze.';
      else if (id === null) errors[k] = `${REQUIRED_FIELDS[k]} is verplicht.`;
      out[k] = id;
    }
  }
  if (!partial || has('languageCode')) {
    const l = String(input.languageCode ?? '').trim().toLowerCase();
    if (!l) errors.languageCode = 'Taal is verplicht.';
    else if (!/^[a-z]{2,8}$/.test(l)) errors.languageCode = 'Ongeldige taal.';
    out.languageCode = l;
  }
  if (!partial || has('status')) {
    const s = String(input.status || 'concept');
    if (!STATUSES.includes(s)) errors.status = 'Ongeldige status.';
    out.status = s;
  }
  for (const k of ['streamIds', 'tagIds']) {
    if (!partial || has(k)) {
      const arr = Array.isArray(input[k]) ? input[k] : [];
      const ids = [...new Set(arr.map(Number))];
      if (ids.some((n) => !Number.isInteger(n) || n <= 0)) errors[k] = 'Ongeldige selectie.';
      if (ids.length > 40) errors[k] = 'Te veel items geselecteerd.';
      out[k] = ids;
    }
  }
  if (!partial || has('newTags')) {
    const arr = Array.isArray(input.newTags) ? input.newTags : [];
    const tags = [...new Set(arr.map((t) => String(t).trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean))];
    if (tags.some((t) => t.length > 60)) errors.newTags = 'Tags mogen maximaal 60 tekens zijn.';
    if (tags.length > 20) errors.newTags = 'Maximaal 20 nieuwe tags.';
    out.newTags = tags;
  }
  for (const k of ['title', 'description', 'usageTips']) {
    const label = out[k] && findPii(out[k]);
    if (label) errors[k] = `Bevat vermoedelijk ${label}. Zet geen persoonsgegevens in de metadata.`;
  }
  for (const t of out.newTags || []) {
    if (findPii(t)) errors.newTags = 'Een tag bevat vermoedelijk persoonsgegevens.';
  }
  return { ok: Object.keys(errors).length === 0, errors, value: out };
}

/** Controleert dat de gekozen lookups bestaan en actief zijn. */
export async function checkLookups(v) {
  const errors = {};
  const check = async (key, sql, val) => {
    if (val == null) return;
    const r = await one(sql, [val]);
    if (!r) errors[key] = 'Deze keuze bestaat niet (meer) of is niet actief.';
  };
  await check('subjectId', 'SELECT id FROM subjects WHERE id = ? AND is_active = 1', v.subjectId);
  await check('gradeId', 'SELECT id FROM grades WHERE id = ? AND is_active = 1', v.gradeId);
  await check('schoolYearId', 'SELECT id FROM school_years WHERE id = ? AND is_active = 1', v.schoolYearId);
  await check('typeId', 'SELECT id FROM material_types WHERE id = ? AND is_active = 1', v.typeId);
  await check('languageCode', 'SELECT code FROM languages WHERE code = ? AND is_active = 1', v.languageCode);
  if (v.streamIds?.length) {
    const rows = await query(
      `SELECT id FROM streams WHERE is_active = 1 AND id IN (${v.streamIds.map(() => '?').join(',')})`,
      v.streamIds
    );
    if (rows.length !== v.streamIds.length) errors.streamIds = 'Een gekozen richting bestaat niet.';
  }
  if (v.tagIds?.length) {
    const rows = await query(`SELECT id FROM tags WHERE id IN (${v.tagIds.map(() => '?').join(',')})`, v.tagIds);
    if (rows.length !== v.tagIds.length) errors.tagIds = 'Een gekozen tag bestaat niet.';
  }
  if (Object.keys(errors).length) throw badRequest('Controleer de ingevulde gegevens.', { errors });
}

export async function getMaterialRow(id) {
  const m = await one('SELECT * FROM materials WHERE id = ?', [id]);
  if (!m) throw notFound('Materiaal niet gevonden.');
  return m;
}

/** Zorgt dat vrije tags bestaan in de (eerste) niet-beheerde categorie; geeft hun ids terug. */
export async function ensureFreeTags(q, names, userId) {
  if (!names?.length) return [];
  const cat = (await q('SELECT id FROM tag_categories WHERE is_managed = 0 ORDER BY sort_order, id LIMIT 1'))[0];
  if (!cat) throw badRequest('Er is geen categorie voor vrije tags. Vraag de beheerder er een aan te maken.');
  const ids = [];
  for (const name of names) {
    // bestaande tag met dezelfde naam (in eender welke categorie) hergebruiken
    const existing = (await q('SELECT id FROM tags WHERE name = ? ORDER BY category_id LIMIT 1', [name]))[0];
    if (existing) ids.push(existing.id);
    else {
      const r = await q('INSERT INTO tags (category_id, name, created_by) VALUES (?, ?, ?)', [cat.id, name, userId]);
      ids.push(r.insertId);
    }
  }
  return ids;
}

export async function setRelations(q, materialId, { streamIds, tagIds }) {
  if (streamIds) {
    await q('DELETE FROM material_streams WHERE material_id = ?', [materialId]);
    for (const s of streamIds) await q('INSERT INTO material_streams (material_id, stream_id) VALUES (?, ?)', [materialId, s]);
  }
  if (tagIds) {
    await q('DELETE FROM material_tags WHERE material_id = ?', [materialId]);
    for (const t of [...new Set(tagIds)]) await q('INSERT INTO material_tags (material_id, tag_id) VALUES (?, ?)', [materialId, t]);
  }
}

/** Momentopname van de metadata voor de versiegeschiedenis. */
export async function snapshot(q, materialId) {
  const m = (
    await q(
      `SELECT m.title, m.description, m.usage_tips, m.status, m.language_code,
              s.name AS subject, g.name AS grade, sy.label AS school_year, t.name AS type
         FROM materials m
         LEFT JOIN subjects s ON s.id = m.subject_id
         LEFT JOIN grades g ON g.id = m.grade_id
         LEFT JOIN school_years sy ON sy.id = m.school_year_id
         LEFT JOIN material_types t ON t.id = m.type_id
        WHERE m.id = ?`,
      [materialId]
    )
  )[0];
  const streams = (await q(
    'SELECT st.name FROM material_streams ms JOIN streams st ON st.id = ms.stream_id WHERE ms.material_id = ? ORDER BY st.name',
    [materialId]
  )).map((r) => r.name);
  const tags = (await q(
    'SELECT tg.name FROM material_tags mt JOIN tags tg ON tg.id = mt.tag_id WHERE mt.material_id = ? ORDER BY tg.name',
    [materialId]
  )).map((r) => r.name);
  const files = (await q(
    'SELECT id, original_name FROM material_files WHERE material_id = ? AND removed_in_version IS NULL ORDER BY id',
    [materialId]
  )).map((r) => ({ id: r.id, name: r.original_name }));
  return { ...m, streams, tags, files };
}

/** Verhoogt het versienummer en bewaart een momentopname. Geeft het nieuwe versienummer terug. */
export async function bumpVersion(q, materialId, userId, note) {
  await q('UPDATE materials SET current_version = current_version + 1, updated_at = NOW() WHERE id = ?', [materialId]);
  const { current_version: v } = (await q('SELECT current_version FROM materials WHERE id = ?', [materialId]))[0];
  return v;
}

export async function recordVersion(q, materialId, version, userId, note) {
  const snap = await snapshot(q, materialId);
  await q(
    'INSERT INTO material_versions (material_id, version_no, changed_by, change_note, snapshot) VALUES (?, ?, ?, ?, ?)',
    [materialId, version, userId, String(note || '').slice(0, 500) || null, JSON.stringify(snap)]
  );
}
