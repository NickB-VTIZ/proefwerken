// Autorisatieregels als pure functies (zoals access.js in het ICT-paspoort) zodat ze los
// getest kunnen worden. Elke route roept deze functies aan; de UI verbergt knoppen enkel
// voor het gemak, de server beslist.

export const ROLES = ['leerkracht', 'vakgroepbeheerder', 'beheerder'];

export const isAdmin = (actor) => actor?.role === 'beheerder';

export function managesSubject(actor, subjectId) {
  if (!actor) return false;
  if (isAdmin(actor)) return true;
  if (actor.role !== 'vakgroepbeheerder' || subjectId == null) return false;
  return actor.subjectIds.includes(Number(subjectId));
}

export const isAuthor = (actor, m) => Boolean(actor && m && m.author_id === actor.id);

export function canViewMaterial(actor, m) {
  if (!actor || !m) return false;
  if (m.deleted_at) return isAdmin(actor);
  if (m.status === 'concept') return isAuthor(actor, m) || managesSubject(actor, m.subject_id);
  return true; // gepubliceerd + gearchiveerd: alle aangemelde medewerkers (lezen)
}

export function canEditMaterial(actor, m) {
  if (!actor || !m || m.deleted_at) return false;
  if (managesSubject(actor, m.subject_id)) return true;
  return isAuthor(actor, m) && m.status !== 'gearchiveerd';
}

export const canArchiveMaterial = (actor, m) => Boolean(m && !m.deleted_at && managesSubject(actor, m.subject_id));
export const canDeleteMaterial = (actor, m) => Boolean(m && !m.deleted_at && managesSubject(actor, m.subject_id));
export const canRestoreDeleted = (actor) => isAdmin(actor);
export const canPurgeMaterial = (actor, m) => Boolean(m && m.deleted_at && isAdmin(actor));
export const canReviewMaterial = (actor, m) => Boolean(m && !m.deleted_at && managesSubject(actor, m.subject_id));

/** Welke statussen mag de actor instellen bij bewaren? */
export function allowedStatuses(actor, m) {
  if (m && managesSubject(actor, m.subject_id)) return ['concept', 'gepubliceerd', 'gearchiveerd'];
  return ['concept', 'gepubliceerd'];
}

/**
 * Mag de actor het vak van materiaal (nieuw of bestaand) op `subjectId` zetten?
 * Auteurs/nieuwe uploads: elk actief vak. Vakgroepbeheerders die andermans materiaal
 * bewerken: enkel naar vakken die ze zelf beheren.
 */
export function canAssignSubject(actor, m, subjectId) {
  if (isAdmin(actor)) return true;
  if (!m || isAuthor(actor, m)) return true;
  return managesSubject(actor, subjectId);
}

/** Mag de actor tags in een beheerde categorie aanmaken? Vrije tags mag iedereen. */
export function canCreateTag(actor, category) {
  if (!category) return false;
  if (!category.is_managed) return true;
  return isAdmin(actor);
}

/**
 * SQL-fragment dat zoekresultaten beperkt tot wat de actor mag zien.
 * `m` is de alias van de materials-tabel.
 */
export function visibilityClause(actor, alias = 'm') {
  if (isAdmin(actor)) return { sql: `${alias}.deleted_at IS NULL`, params: [] };
  const parts = [`${alias}.status <> 'concept'`, `${alias}.author_id = ?`];
  const params = [actor.id];
  if (actor.role === 'vakgroepbeheerder' && actor.subjectIds.length) {
    parts.push(`${alias}.subject_id IN (${actor.subjectIds.map(() => '?').join(',')})`);
    params.push(...actor.subjectIds);
  }
  return { sql: `${alias}.deleted_at IS NULL AND (${parts.join(' OR ')})`, params };
}

/** Rechten die de frontend nodig heeft om knoppen te tonen (server blijft beslissen). */
export function permissionsFor(actor, m) {
  return {
    edit: canEditMaterial(actor, m),
    archive: canArchiveMaterial(actor, m) && m.status !== 'gearchiveerd',
    unarchive: canArchiveMaterial(actor, m) && m.status === 'gearchiveerd',
    delete: canDeleteMaterial(actor, m),
    review: canReviewMaterial(actor, m),
    restore: Boolean(m?.deleted_at) && canRestoreDeleted(actor),
    purge: canPurgeMaterial(actor, m),
    statuses: allowedStatuses(actor, m),
  };
}
