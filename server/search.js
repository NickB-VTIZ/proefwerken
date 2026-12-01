// Opbouw van de zoekquery. Pure functie (geen DB-toegang) zodat filters los getest kunnen worden.
// Alle waarden gaan via placeholders; enkel whitelisted SQL-fragmenten worden samengevoegd.
import { visibilityClause } from './access.js';

export const SORTS = {
  recent: 'm.updated_at DESC, m.id DESC',
  usage: 'active_users DESC, m.download_count DESC, m.updated_at DESC',
  year: 'sy.label DESC, m.title ASC',
  alpha: 'm.title ASC, m.id ASC',
};

const ids = (v) =>
  String(v ?? '')
    .split(',')
    .map((x) => Number(x))
    .filter((n) => Number.isInteger(n) && n > 0)
    .slice(0, 50);

const likeEscape = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export function tokenize(q) {
  return String(q || '')
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^[#"']+|["']+$/g, '').trim())
    .filter((t) => t.length >= 2)
    .slice(0, 8);
}

/**
 * @param {object} f  querystring-filters
 * @param {object} actor  aangemelde gebruiker
 * @returns {{ where: string, params: any[], orderBy: string, limit: number, offset: number, page: number, pageSize: number }}
 */
export function buildSearch(f, actor) {
  const where = [];
  const params = [];
  const vis = visibilityClause(actor, 'm');
  where.push(vis.sql);
  params.push(...vis.params);

  const inList = (col, values) => {
    if (!values.length) return;
    where.push(`${col} IN (${values.map(() => '?').join(',')})`);
    params.push(...values);
  };

  inList('m.school_year_id', ids(f.schoolYear));
  inList('m.subject_id', ids(f.subject));
  inList('m.grade_id', ids(f.grade));
  inList('m.type_id', ids(f.type));
  inList('m.period_id', ids(f.period));
  const classes = ids(f.klas);
  if (classes.length) {
    where.push(
      `EXISTS (SELECT 1 FROM material_classes mcf WHERE mcf.material_id = m.id AND mcf.class_id IN (${classes
        .map(() => '?')
        .join(',')}))`
    );
    params.push(...classes);
  }
  inList('m.author_id', ids(f.author));

  const graden = ids(f.graad).filter((n) => n <= 3);
  if (graden.length) {
    where.push(`m.grade_id IN (SELECT id FROM grades WHERE graad IN (${graden.map(() => '?').join(',')}))`);
    params.push(...graden);
  }

  const streams = ids(f.stream);
  if (streams.length) {
    where.push(
      `EXISTS (SELECT 1 FROM material_streams ms WHERE ms.material_id = m.id AND ms.stream_id IN (${streams
        .map(() => '?')
        .join(',')}))`
    );
    params.push(...streams);
  }

  const langs = String(f.language || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z]{2,8}$/.test(s));
  inList('m.language_code', langs);

  // Tags: materiaal moet ALLE gekozen tags hebben (verfijnen).
  for (const t of ids(f.tag).slice(0, 10)) {
    where.push('EXISTS (SELECT 1 FROM material_tags mt WHERE mt.material_id = m.id AND mt.tag_id = ?)');
    params.push(t);
  }

  // "Nog in gebruik door" leerkracht X ('me' = jezelf)
  const usedBy = ids(String(f.usedBy ?? '').replace(/\bme\b/, String(actor.id)));
  if (usedBy.length) {
    where.push(
      `EXISTS (SELECT 1 FROM material_users mu WHERE mu.material_id = m.id AND mu.user_id IN (${usedBy
        .map(() => '?')
        .join(',')}))`
    );
    params.push(...usedBy);
  }
  if (f.mine === '1') {
    where.push('m.author_id = ?');
    params.push(actor.id);
  }
  if (f.favorites === '1') {
    where.push('EXISTS (SELECT 1 FROM favorites fv WHERE fv.material_id = m.id AND fv.user_id = ?)');
    params.push(actor.id);
  }

  // Status: standaard 'actief' (concept + gepubliceerd). 'alle' toont ook archief.
  const status = String(f.status || 'actief');
  if (status === 'actief') where.push("m.status <> 'gearchiveerd'");
  else if (['concept', 'gepubliceerd', 'gearchiveerd'].includes(status)) {
    where.push('m.status = ?');
    params.push(status);
  }

  for (const term of tokenize(f.q)) {
    const like = `%${likeEscape(term)}%`;
    where.push(
      `(m.title LIKE ? OR m.description LIKE ? OR EXISTS (SELECT 1 FROM material_tags mt2 JOIN tags tg2 ON tg2.id = mt2.tag_id
         WHERE mt2.material_id = m.id AND tg2.name LIKE ?))`
    );
    params.push(like, like, like);
  }

  const pageSize = Math.min(Math.max(Number(f.pageSize) || 24, 1), 100);
  const page = Math.max(Number(f.page) || 1, 1);
  return {
    where: where.join(' AND '),
    params,
    orderBy: SORTS[f.sort] || SORTS.recent,
    limit: pageSize,
    offset: (page - 1) * pageSize,
    page,
    pageSize,
  };
}
