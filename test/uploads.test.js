import './env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { magicMatches, validateFileMeta, sanitizeFilename, extOf, contentDisposition, resolveStored } from '../server/uploads.js';
import { validateMeta, findPii } from '../server/materials.js';
import { toCsv } from '../server/lib/csv.js';

const PDF = Buffer.from('%PDF-1.4\n...');
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);
const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
const EXE = Buffer.from('MZ\x90\x00');

test('extensie-allowlist', () => {
  assert.equal(validateFileMeta('toets.pdf', 100), null);
  assert.equal(validateFileMeta('toets.docx', 100), null);
  assert.match(validateFileMeta('virus.exe', 100), /niet toegelaten/);
  assert.match(validateFileMeta('script.js', 100), /niet toegelaten/);
  assert.match(validateFileMeta('geen-extensie', 100), /niet toegelaten/);
});

test('groottelimiet en lege bestanden', () => {
  assert.match(validateFileMeta('groot.pdf', 2 * 1024 * 1024), /groter dan 1 MB/);
  assert.match(validateFileMeta('leeg.pdf', 0), /leeg/);
});

test('inhoud moet overeenkomen met de extensie (magic bytes)', () => {
  assert.equal(magicMatches('pdf', PDF), true);
  assert.equal(magicMatches('pdf', EXE), false);
  assert.equal(magicMatches('docx', ZIP), true);
  assert.equal(magicMatches('docx', PDF), false);
  assert.equal(magicMatches('doc', OLE), true);
  assert.equal(magicMatches('xlsx', EXE), false);
  assert.equal(magicMatches('txt', Buffer.from('gewone tekst')), true);
  assert.equal(magicMatches('txt', Buffer.from([0x41, 0x00, 0x42])), false);
  assert.equal(magicMatches('exe', EXE), false);
});

test('bestandsnamen worden opgeschoond', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('a<b>:c?.pdf'), 'a_b_c_.pdf');
  assert.equal(extOf('Proefwerk.PDF'), 'pdf');
  assert.ok(sanitizeFilename('x'.repeat(300) + '.pdf').endsWith('.pdf'));
});

test('opslagpaden kunnen niet buiten DATA_DIR', () => {
  assert.throws(() => resolveStored('../../etc/passwd'));
  assert.ok(resolveStored('2026/12/a.pdf').endsWith('2026/12/a.pdf'));
});

test('Content-Disposition met UTF-8-naam', () => {
  const h = contentDisposition('Remediëring "1".pdf');
  assert.match(h, /^attachment; filename="Remedi_ring _1_.pdf"; filename\*=UTF-8''/);
});

test('metadata: verplichte velden en persoonsgegevens', () => {
  const r = validateMeta({ title: 'ab' });
  assert.equal(r.ok, false);
  for (const k of ['title', 'subjectId', 'classIds']) assert.ok(r.errors[k], k);
  for (const k of ['gradeId', 'schoolYearId', 'typeId', 'languageCode', 'periodId']) assert.equal(r.errors[k], undefined, `${k} is optioneel`);
  const ok = validateMeta({ title: 'Toets breuken', subjectId: 1, classIds: [3, '4', 3], periodId: 2, newTags: ['  Open Boek '] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value.classIds, [3, 4]);
  assert.equal(ok.value.periodId, 2);
  assert.equal(ok.value.status, 'gepubliceerd');
  assert.deepEqual(ok.value.newTags, ['open boek']);
  assert.equal(validateMeta({ title: 'abc', subjectId: 1, classIds: ['x'] }).errors.classIds, 'Ongeldige klas.');
  assert.equal(findPii('mail jan.peeters@school.be'), 'een e-mailadres');
  assert.equal(findPii('RRN 85.07.30-033.28'), 'een rijksregisternummer');
  assert.equal(findPii('Proefwerk 2025-2026 hoofdstuk 3'), null);
  assert.equal(validateMeta({ title: 'Punten van leerling x@y.be' }, { partial: true }).ok, false);
});

test('CSV: puntkomma, BOM en bescherming tegen formules', () => {
  const csv = toCsv([{ label: 'A', key: 'a' }, { label: 'B', key: 'b' }], [{ a: '=HYPERLINK("x")', b: 'x;y' }]);
  assert.ok(csv.startsWith('\ufeffA;B'));
  assert.match(csv, /"'=HYPERLINK\(""x""\)";"x;y"/);
});
