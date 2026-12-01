import './env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSearch, tokenize, SORTS } from '../server/search.js';

const teacher = { id: 7, role: 'leerkracht', subjectIds: [] };
const admin = { id: 1, role: 'beheerder', subjectIds: [] };

test('standaard: enkel actief materiaal, zichtbaarheid toegepast', () => {
  const s = buildSearch({}, teacher);
  assert.match(s.where, /status <> 'gearchiveerd'/);
  assert.match(s.where, /status <> 'concept' OR m.author_id = \?/);
  assert.equal(s.orderBy, SORTS.recent);
  assert.equal(s.limit, 24);
});

test('meerdere filters tegelijk worden gecombineerd met AND', () => {
  const s = buildSearch({ schoolYear: '3,4', subject: '2', grade: '5', type: '1', language: 'nl,fr', author: '9', stream: '6', graad: '2' }, admin);
  assert.match(s.where, /m.school_year_id IN \(\?,\?\)/);
  assert.match(s.where, /m.subject_id IN \(\?\)/);
  assert.match(s.where, /m.language_code IN \(\?,\?\)/);
  assert.match(s.where, /material_streams/);
  assert.match(s.where, /graad IN/);
  for (const v of [3, 4, 2, 5, 1, 9, 6, 'nl', 'fr']) assert.ok(s.params.includes(v), `param ${v}`);
});

test('filters op klas en periode', () => {
  const s = buildSearch({ klas: '4,5', period: '2' }, admin);
  assert.match(s.where, /material_classes mcf/);
  assert.match(s.where, /m.period_id IN \(\?\)/);
  for (const v of [4, 5, 2]) assert.ok(s.params.includes(v));
});

test('tags: materiaal moet alle gekozen tags hebben', () => {
  const s = buildSearch({ tag: '11,12' }, admin);
  assert.equal((s.where.match(/mt.tag_id = \?/g) || []).length, 2);
});

test('"nog in gebruik door mij"', () => {
  const s = buildSearch({ usedBy: 'me' }, teacher);
  assert.match(s.where, /material_users/);
  assert.ok(s.params.includes(7));
  const s2 = buildSearch({ usedBy: 'me,12' }, teacher);
  assert.ok(s2.params.includes(7) && s2.params.includes(12));
});

test('zoektermen in titel, omschrijving en tags; LIKE-tekens worden ge-escaped', () => {
  assert.deepEqual(tokenize('  Wet van OHM  a '), ['wet', 'van', 'ohm']);
  const s = buildSearch({ q: '100%_ohm' }, admin);
  assert.ok(s.params.includes('%100\\%\\_ohm%'));
  assert.match(s.where, /m.title LIKE \? OR m.description LIKE \?/);
});

test('ongeldige waarden en SQL-injectie worden genegeerd', () => {
  const s = buildSearch({ subject: "1) OR 1=1 --", sort: 'DROP TABLE', language: "nl'; --", pageSize: '9999', page: '-3' }, admin);
  assert.doesNotMatch(s.where, /OR 1=1/);
  assert.equal(s.orderBy, SORTS.recent);
  assert.equal(s.limit, 100);
  assert.equal(s.offset, 0);
  assert.ok(!s.params.includes("nl'; --"));
});

test('sorteeropties', () => {
  assert.equal(buildSearch({ sort: 'usage' }, admin).orderBy, SORTS.usage);
  assert.equal(buildSearch({ sort: 'alpha' }, admin).orderBy, SORTS.alpha);
  assert.equal(buildSearch({ sort: 'year' }, admin).orderBy, SORTS.year);
  assert.equal(buildSearch({ status: 'alle' }, admin).where.includes("status <> 'gearchiveerd'"), false);
});
