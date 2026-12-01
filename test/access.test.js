import './env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canViewMaterial, canEditMaterial, canArchiveMaterial, canDeleteMaterial, canPurgeMaterial,
  canAssignSubject, allowedStatuses, canCreateTag, visibilityClause, managesSubject,
} from '../server/access.js';

const teacher = { id: 10, role: 'leerkracht', subjectIds: [] };
const other = { id: 11, role: 'leerkracht', subjectIds: [] };
const vgb = { id: 20, role: 'vakgroepbeheerder', subjectIds: [1, 2] };
const admin = { id: 1, role: 'beheerder', subjectIds: [] };

const mat = (o = {}) => ({ id: 5, author_id: 10, subject_id: 1, status: 'gepubliceerd', deleted_at: null, ...o });

test('gepubliceerd en gearchiveerd materiaal is leesbaar voor elke aangemelde medewerker', () => {
  assert.equal(canViewMaterial(other, mat()), true);
  assert.equal(canViewMaterial(other, mat({ status: 'gearchiveerd' })), true);
  assert.equal(canViewMaterial(null, mat()), false);
});

test('concept is enkel zichtbaar voor auteur, vakgroepbeheerder van dat vak en beheerder', () => {
  const c = mat({ status: 'concept' });
  assert.equal(canViewMaterial(teacher, c), true);
  assert.equal(canViewMaterial(other, c), false);
  assert.equal(canViewMaterial(vgb, c), true);
  assert.equal(canViewMaterial(vgb, mat({ status: 'concept', subject_id: 9 })), false);
  assert.equal(canViewMaterial(admin, c), true);
});

test('verwijderd materiaal is enkel zichtbaar voor de beheerder', () => {
  const d = mat({ deleted_at: new Date() });
  assert.equal(canViewMaterial(teacher, d), false);
  assert.equal(canViewMaterial(vgb, d), false);
  assert.equal(canViewMaterial(admin, d), true);
});

test('bewerken: auteur (niet gearchiveerd), vakgroepbeheerder binnen vak, beheerder', () => {
  assert.equal(canEditMaterial(teacher, mat()), true);
  assert.equal(canEditMaterial(teacher, mat({ status: 'gearchiveerd' })), false);
  assert.equal(canEditMaterial(other, mat()), false);
  assert.equal(canEditMaterial(vgb, mat()), true);
  assert.equal(canEditMaterial(vgb, mat({ subject_id: 9, author_id: 99 })), false);
  assert.equal(canEditMaterial(admin, mat({ subject_id: 9 })), true);
});

test('archiveren/verwijderen: niet door gewone leerkracht, ook niet eigen materiaal', () => {
  assert.equal(canArchiveMaterial(teacher, mat()), false);
  assert.equal(canDeleteMaterial(teacher, mat()), false);
  assert.equal(canArchiveMaterial(vgb, mat()), true);
  assert.equal(canDeleteMaterial(vgb, mat({ subject_id: 3 })), false);
  assert.equal(canDeleteMaterial(admin, mat({ subject_id: 3 })), true);
});

test('definitief wissen enkel door beheerder en enkel vanuit de prullenbak', () => {
  assert.equal(canPurgeMaterial(admin, mat()), false);
  assert.equal(canPurgeMaterial(admin, mat({ deleted_at: new Date() })), true);
  assert.equal(canPurgeMaterial(vgb, mat({ deleted_at: new Date() })), false);
});

test('statussen en vakwissels', () => {
  assert.deepEqual(allowedStatuses(teacher, mat()), ['concept', 'gepubliceerd']);
  assert.ok(allowedStatuses(vgb, mat()).includes('gearchiveerd'));
  assert.equal(canAssignSubject(teacher, mat(), 9), true); // auteur
  assert.equal(canAssignSubject(vgb, mat({ author_id: 99 }), 9), false); // niet-beheerd vak
  assert.equal(canAssignSubject(vgb, mat({ author_id: 99 }), 2), true);
});

test('vakgroepbeheerder zonder vakken beheert niets', () => {
  assert.equal(managesSubject({ id: 3, role: 'vakgroepbeheerder', subjectIds: [] }, 1), false);
});

test('tags: vrije tags voor iedereen, beheerde categorie enkel beheerder', () => {
  assert.equal(canCreateTag(teacher, { is_managed: 0 }), true);
  assert.equal(canCreateTag(teacher, { is_managed: 1 }), false);
  assert.equal(canCreateTag(admin, { is_managed: 1 }), true);
});

test('visibilityClause filtert concepten en verwijderd materiaal', () => {
  const t = visibilityClause(teacher);
  assert.match(t.sql, /deleted_at IS NULL/);
  assert.match(t.sql, /status <> 'concept'/);
  assert.deepEqual(t.params, [10]);
  const v = visibilityClause(vgb);
  assert.deepEqual(v.params, [20, 1, 2]);
  assert.equal(visibilityClause(admin).params.length, 0);
});
