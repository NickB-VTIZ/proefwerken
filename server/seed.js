// Demo-/seeddata met realistische maar FICTIEVE vakken, leerkrachten en proefwerken.
// Demo-gebruikers hebben is_demo=1 en kunnen nooit aanmelden.
// Gebruik:  npm run seed            (enkel als er nog geen materiaal is)
//           npm run seed -- --force (voegt demodata toe, ook als er al materiaal is)
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { query, one, tx, waitForDb, closePool } from './db.js';
import { migrate } from './migrate.js';
import { ensureLocalAccounts } from './bootstrap.js';
import { recordVersion } from './materials.js';

const SUBJECTS = [
  ['Wiskunde', 'WIS'], ['Nederlands', 'NED'], ['Frans', 'FRA'], ['Engels', 'ENG'], ['Geschiedenis', 'GES'],
  ['Aardrijkskunde', 'AAR'], ['Natuurwetenschappen', 'NWE'], ['Fysica', 'FYS'], ['Chemie', 'CHE'],
  ['Elektriciteit', 'ELE'], ['Elektromechanica', 'EM'], ['Mechanica', 'MEC'], ['Houtbewerking', 'HOU'],
  ['Bouw', 'BOU'], ['Informatica', 'INF'], ['Lassen', 'LAS'], ['Lichamelijke opvoeding', 'LO'], ['Godsdienst', 'GOD'],
];
const GRADES = [
  ['1ste jaar', 1, 1], ['2de jaar', 1, 2], ['3de jaar', 2, 3], ['4de jaar', 2, 4],
  ['5de jaar', 3, 5], ['6de jaar', 3, 6], ['7de jaar (Se-n-Se)', 3, 7],
];
const STREAMS = [
  ['STEM-technieken', 'STT'], ['Elektriciteit', 'ELE'], ['Elektromechanische technieken', 'EMT'],
  ['Mechanische technieken', 'MT'], ['Houttechnieken', 'HT'], ['Bouwtechnieken', 'BT'],
  ['Elektrotechnieken', 'ET'], ['Industriële wetenschappen', 'IW'], ['Koel- en warmtetechnieken', 'KWT'],
  ['Elektrische installaties', 'EI'],
];
const YEARS = ['2021-2022', '2022-2023', '2023-2024', '2024-2025', '2025-2026', '2026-2027'];
const TEACHERS = [
  ['An', 'Peeters', 'vakgroepbeheerder', ['Wiskunde', 'Fysica']],
  ['Bart', 'Janssens', 'leerkracht'], ['Charlotte', 'Maes', 'leerkracht'], ['Dirk', 'Jacobs', 'leerkracht'],
  ['Els', 'Mertens', 'leerkracht'], ['Frank', 'Willems', 'vakgroepbeheerder', ['Elektriciteit', 'Elektromechanica']],
  ['Griet', 'Claes', 'leerkracht'], ['Hans', 'Goossens', 'leerkracht'], ['Ilse', 'Wouters', 'leerkracht'],
  ['Jef', 'De Smet', 'leerkracht'], ['Karen', 'Hermans', 'leerkracht'], ['Luc', 'Van den Broeck', 'leerkracht'],
];
const TAGS = {
  Thema: ['goniometrie', 'functies', 'vergelijkingen', 'statistiek', 'wet van ohm', 'schakelingen', 'pneumatica',
    'hydraulica', 'technisch tekenen', 'spreekvaardigheid', 'leesvaardigheid', 'grammatica', 'woordenschat',
    'eerste wereldoorlog', 'klimaat', 'krachten', 'elektrische veiligheid', 'plc', 'cnc', 'meten', 'verbindingen', 'programmeren'],
  Leerplandoel: ['LPD 3', 'LPD 7', 'LPD 12', 'LPD 15', 'LPD 21', 'LPD 28', 'MAVO 2', 'MAVO 5'],
  'Vrije tag': ['differentiatie', 'open boek', 'met rekenmachine', 'zonder rekenmachine', 'groepswerk', 'herexamen',
    'digitaal', 'praktijk', 'tweede zit', 'ict-integratie'],
};

// [titel, vak, leerjaar, schooljaar, type, taal, tags, richtingen, status, omschrijving]
const MATERIALS = [
  ['Proefwerk goniometrie — rechthoekige driehoeken', 'Wiskunde', '3de jaar', '2025-2026', 'Proefwerk', 'nl', ['goniometrie', 'LPD 12', 'met rekenmachine'], ['STEM-technieken', 'Elektromechanische technieken'], 'gepubliceerd', 'Kerstproefwerk over sinus, cosinus en tangens in rechthoekige driehoeken, met toepassingen uit de praktijk (hellingen, ladders).'],
  ['Verbetersleutel goniometrie — rechthoekige driehoeken', 'Wiskunde', '3de jaar', '2025-2026', 'Verbetersleutel', 'nl', ['goniometrie', 'LPD 12'], ['STEM-technieken'], 'gepubliceerd', 'Volledige uitwerking met puntenverdeling per deelvraag.'],
  ['Toets eerstegraadsvergelijkingen', 'Wiskunde', '2de jaar', '2024-2025', 'Toets', 'nl', ['vergelijkingen', 'LPD 7', 'zonder rekenmachine'], [], 'gepubliceerd', 'Korte toets (25 min) over het oplossen van eerstegraadsvergelijkingen met breuken.'],
  ['Examen functies en grafieken juni', 'Wiskunde', '4de jaar', '2023-2024', 'Examen', 'nl', ['functies', 'LPD 15'], ['STEM-technieken', 'Industriële wetenschappen'], 'gepubliceerd', 'Juni-examen: lineaire en kwadratische functies, nulpunten en tekenschema.'],
  ['Remediëring statistiek — centrum- en spreidingsmaten', 'Wiskunde', '4de jaar', '2025-2026', 'Remediëring', 'nl', ['statistiek', 'differentiatie'], [], 'gepubliceerd', 'Extra oefenreeks met stapsgewijze uitleg voor leerlingen die het proefwerk niet haalden.'],
  ['Proefwerk wet van Ohm en vermogen', 'Elektriciteit', '3de jaar', '2025-2026', 'Proefwerk', 'nl', ['wet van ohm', 'schakelingen', 'met rekenmachine'], ['Elektriciteit', 'Elektromechanische technieken'], 'gepubliceerd', 'Serie- en parallelschakelingen, berekenen van spanning, stroom, weerstand en vermogen.'],
  ['Praktijkopdracht: bedrading lichtkring met wisselschakelaar', 'Elektriciteit', '4de jaar', '2024-2025', 'Praktijkopdracht', 'nl', ['schakelingen', 'elektrische veiligheid', 'praktijk'], ['Elektriciteit', 'Elektrische installaties'], 'gepubliceerd', 'Praktijkproef met opbouwschema, materiaallijst en veiligheidschecklist.'],
  ['Beoordelingsrubric praktijkproef elektrische installaties', 'Elektriciteit', '5de jaar', '2025-2026', 'Beoordelingsrubric', 'nl', ['elektrische veiligheid', 'praktijk', 'LPD 21'], ['Elektrische installaties'], 'gepubliceerd', 'Rubric met 4 niveaus voor afwerking, veiligheid, meten en documentatie.'],
  ['Examen PLC-programmering basis', 'Elektromechanica', '5de jaar', '2024-2025', 'Examen', 'nl', ['plc', 'programmeren'], ['Elektromechanische technieken'], 'gepubliceerd', 'Ladderlogica, timers en tellers. Inclusief simulatieproject.'],
  ['Toets pneumatische schakelingen', 'Elektromechanica', '4de jaar', '2025-2026', 'Toets', 'nl', ['pneumatica', 'schakelingen'], ['Elektromechanische technieken', 'Mechanische technieken'], 'gepubliceerd', 'Symbolen, enkel- en dubbelwerkende cilinders, 5/2-ventielen.'],
  ['Proefwerk hydraulica — drukken en krachten', 'Elektromechanica', '6de jaar', '2022-2023', 'Proefwerk', 'nl', ['hydraulica', 'krachten'], ['Elektromechanische technieken'], 'gepubliceerd', 'Wet van Pascal, berekeningen van zuigerkrachten en snelheden.'],
  ['Technisch tekenen: aanzichten en doorsneden', 'Mechanica', '3de jaar', '2023-2024', 'Taak', 'nl', ['technisch tekenen'], ['Mechanische technieken'], 'gepubliceerd', 'Taak met 6 werkstukken, uit te werken in de drie aanzichten.'],
  ['CNC-draaien: praktijkproef as met schroefdraad', 'Mechanica', '6de jaar', '2025-2026', 'Praktijkopdracht', 'nl', ['cnc', 'meten', 'praktijk'], ['Mechanische technieken'], 'concept', 'Werktekening, toleranties en meetrapport.'],
  ['Houtverbindingen: pen-en-gat praktijkproef', 'Houtbewerking', '3de jaar', '2024-2025', 'Praktijkopdracht', 'nl', ['verbindingen', 'praktijk'], ['Houttechnieken'], 'gepubliceerd', 'Opdracht met werktekening en beoordelingscriteria.'],
  ['Examen materiaalkennis hout', 'Houtbewerking', '4de jaar', '2021-2022', 'Examen', 'nl', ['LPD 3'], ['Houttechnieken'], 'gepubliceerd', 'Houtsoorten, eigenschappen en plaatmaterialen.'],
  ['Proefwerk metselverbanden', 'Bouw', '3de jaar', '2022-2023', 'Proefwerk', 'nl', ['verbindingen'], ['Bouwtechnieken'], 'gepubliceerd', 'Halfsteens-, kruis- en Vlaams verband herkennen en tekenen.'],
  ['Leesvaardigheid: informatieve teksten', 'Nederlands', '2de jaar', '2025-2026', 'Proefwerk', 'nl', ['leesvaardigheid', 'LPD 21'], [], 'gepubliceerd', 'Kerstproefwerk met drie informatieve teksten en vragen op verschillende denkniveaus.'],
  ['Spreekopdracht: een technisch proces uitleggen', 'Nederlands', '4de jaar', '2024-2025', 'Taak', 'nl', ['spreekvaardigheid', 'groepswerk'], [], 'gepubliceerd', 'Leerlingen leggen in 3 minuten een proces uit hun richting uit. Met rubric.'],
  ['Spreekopdracht technisch proces — rubric', 'Nederlands', '4de jaar', '2024-2025', 'Beoordelingsrubric', 'nl', ['spreekvaardigheid'], [], 'gepubliceerd', 'Rubric bij de spreekopdracht.'],
  ['Grammatica: zinsontleding en woordbenoemen', 'Nederlands', '1ste jaar', '2023-2024', 'Toets', 'nl', ['grammatica'], [], 'gepubliceerd', ''],
  ['Contrôle: le passé composé', 'Frans', '2de jaar', '2025-2026', 'Toets', 'fr', ['grammatica', 'MAVO 2'], [], 'gepubliceerd', 'Korte toets passé composé met être en avoir.'],
  ['Examen Frans: compréhension à la lecture', 'Frans', '4de jaar', '2024-2025', 'Examen', 'fr', ['leesvaardigheid', 'MAVO 5'], [], 'gepubliceerd', 'Leesvaardigheidsexamen met authentieke teksten over werk en techniek.'],
  ['English test: technical vocabulary — tools', 'Engels', '3de jaar', '2025-2026', 'Toets', 'en', ['woordenschat'], ['Elektromechanische technieken', 'Mechanische technieken'], 'gepubliceerd', 'Vocabulary test on workshop tools and safety instructions.'],
  ['English exam: reading & writing a formal email', 'Engels', '5de jaar', '2023-2024', 'Examen', 'en', ['leesvaardigheid'], [], 'gepubliceerd', 'Reading comprehension and writing a formal email to a supplier.'],
  ['De Eerste Wereldoorlog in Vlaanderen', 'Geschiedenis', '4de jaar', '2022-2023', 'Proefwerk', 'nl', ['eerste wereldoorlog'], [], 'gearchiveerd', 'Bronnenanalyse en tijdlijn. Vervangen door nieuwe versie met digitale bronnen.'],
  ['De Eerste Wereldoorlog in Vlaanderen (digitale bronnen)', 'Geschiedenis', '4de jaar', '2025-2026', 'Proefwerk', 'nl', ['eerste wereldoorlog', 'digitaal'], [], 'gepubliceerd', 'Vernieuwde versie met digitale bronnen en een open boek-deel.'],
  ['Klimaatzones en klimatogrammen', 'Aardrijkskunde', '3de jaar', '2024-2025', 'Toets', 'nl', ['klimaat'], [], 'gepubliceerd', 'Klimatogrammen lezen en klimaatzones bepalen.'],
  ['Natuurwetenschappen: krachten en beweging', 'Natuurwetenschappen', '1ste jaar', '2025-2026', 'Proefwerk', 'nl', ['krachten'], [], 'gepubliceerd', ''],
  ['Fysica: eenparig versnelde beweging', 'Fysica', '4de jaar', '2023-2024', 'Proefwerk', 'nl', ['krachten', 'met rekenmachine'], ['STEM-technieken', 'Industriële wetenschappen'], 'gepubliceerd', 'Grafieken x(t), v(t) en a(t). Berekeningen met remafstand.'],
  ['Chemie: stoichiometrie herexamen', 'Chemie', '5de jaar', '2022-2023', 'Examen', 'nl', ['herexamen', 'tweede zit'], ['Industriële wetenschappen'], 'gepubliceerd', 'Herexamen stoichiometrie en molbegrip.'],
  ['Informatica: programmeren in Python — lussen', 'Informatica', '3de jaar', '2025-2026', 'Taak', 'nl', ['programmeren', 'ict-integratie'], ['STEM-technieken'], 'concept', 'Taak met 5 opdrachten rond for- en while-lussen.'],
  ['Lassen: praktijkproef MIG/MAG hoeklas', 'Lassen', '6de jaar', '2024-2025', 'Praktijkopdracht', 'nl', ['praktijk', 'verbindingen'], ['Mechanische technieken'], 'gepubliceerd', 'Praktijkproef met visuele inspectie en breekproef.'],
  ['Proefwerk wet van Ohm (oude versie)', 'Elektriciteit', '3de jaar', '2021-2022', 'Proefwerk', 'nl', ['wet van ohm'], ['Elektriciteit'], 'gepubliceerd', 'Oudere versie van het proefwerk wet van Ohm.'],
  ['Bijlage: formularium elektriciteit 3de graad', 'Elektriciteit', '5de jaar', '2025-2026', 'Bijlage', 'nl', ['wet van ohm', 'schakelingen'], ['Elektriciteit', 'Elektrotechnieken'], 'gepubliceerd', 'Formularium dat leerlingen mogen gebruiken bij proefwerken.'],
  ['Koeltechniek: het koelproces in een log-p,h-diagram', 'Elektromechanica', '7de jaar (Se-n-Se)', '2025-2026', 'Proefwerk', 'nl', [], ['Koel- en warmtetechnieken'], 'gepubliceerd', ''],
];

// [klas, leerjaar, richting]
const CLASSES = [
  ['1A', '1ste jaar', null], ['1B', '1ste jaar', null], ['2A', '2de jaar', null], ['2STEM', '2de jaar', 'STEM-technieken'],
  ['3EM', '3de jaar', 'Elektromechanische technieken'], ['3ELE', '3de jaar', 'Elektriciteit'], ['3MT', '3de jaar', 'Mechanische technieken'],
  ['3HT', '3de jaar', 'Houttechnieken'], ['3BT', '3de jaar', 'Bouwtechnieken'], ['3STEM', '3de jaar', 'STEM-technieken'],
  ['4EM', '4de jaar', 'Elektromechanische technieken'], ['4ELE', '4de jaar', 'Elektriciteit'], ['4MT', '4de jaar', 'Mechanische technieken'],
  ['4HT', '4de jaar', 'Houttechnieken'], ['4IW', '4de jaar', 'Industriële wetenschappen'],
  ['5EM', '5de jaar', 'Elektromechanische technieken'], ['5EI', '5de jaar', 'Elektrische installaties'], ['5ET', '5de jaar', 'Elektrotechnieken'],
  ['5MT', '5de jaar', 'Mechanische technieken'], ['5IW', '5de jaar', 'Industriële wetenschappen'],
  ['6EM', '6de jaar', 'Elektromechanische technieken'], ['6EI', '6de jaar', 'Elektrische installaties'], ['6ET', '6de jaar', 'Elektrotechnieken'],
  ['6MT', '6de jaar', 'Mechanische technieken'], ['6IW', '6de jaar', 'Industriële wetenschappen'],
  ['7KWT', '7de jaar (Se-n-Se)', 'Koel- en warmtetechnieken'],
];

/**
 * Demo-klassen + koppeling van demomateriaal aan klassen en periodes (v1.1.0).
 * Idempotent: doet niets als er al klassen bestaan.
 */
export async function seedClasses(log = console.log) {
  const [{ n }] = await query('SELECT COUNT(*) AS n FROM classes');
  if (Number(n)) return;
  const grades = Object.fromEntries((await query('SELECT id, name FROM grades')).map((r) => [r.name, r.id]));
  const streams = Object.fromEntries((await query('SELECT id, name FROM streams')).map((r) => [r.name, r.id]));
  if (!Object.keys(grades).length) return;
  for (const [i, [name, grade, stream]] of CLASSES.entries()) {
    await query('INSERT IGNORE INTO classes (name, grade_id, stream_id, sort_order) VALUES (?, ?, ?, ?)', [
      name, grades[grade] ?? null, stream ? streams[stream] ?? null : null, i,
    ]);
  }
  // demomateriaal zonder klas koppelen aan klassen van hetzelfde leerjaar (en richting indien opgegeven)
  const mats = await query('SELECT id, grade_id FROM materials WHERE id NOT IN (SELECT material_id FROM material_classes)');
  const periods = (await query('SELECT id FROM periods ORDER BY sort_order')).map((r) => r.id);
  for (const m of mats) {
    const ms = (await query('SELECT stream_id FROM material_streams WHERE material_id = ?', [m.id])).map((r) => r.stream_id);
    let cls = await query('SELECT id, stream_id FROM classes WHERE grade_id = ? ORDER BY sort_order', [m.grade_id]);
    if (ms.length) cls = cls.filter((c) => ms.includes(c.stream_id)).concat(cls.filter((c) => !c.stream_id)).slice(0, 3);
    else cls = cls.slice(0, 2);
    for (const c of cls) await query('INSERT IGNORE INTO material_classes (material_id, class_id) VALUES (?, ?)', [m.id, c.id]);
    if (periods.length) await query('UPDATE materials SET period_id = COALESCE(period_id, ?) WHERE id = ?', [periods[m.id % 3], m.id]);
  }
  log(`[seed] ${CLASSES.length} demoklassen aangemaakt en gekoppeld aan ${mats.length} materialen.`);
}

// Minimale, geldige PDF met één regel tekst (zonder externe bibliotheek).
export function makePdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => `\\${c}`).replace(/[^\x20-\x7e]/g, '?');
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 16 : 11} Tf 60 ${770 - i * 22} Td (${esc(l)}) Tj ET`).join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

async function writeFileRow(q, materialId, name, buf, version, userId, createdAt) {
  const rel = path.posix.join('demo', `${crypto.randomUUID()}.pdf`);
  const abs = path.join(config.dataDir, rel);
  await fs.mkdir(path.dirname(abs), { recursive: true });
  await fs.writeFile(abs, buf);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  await q(
    `INSERT INTO material_files (material_id, original_name, stored_path, mime, size_bytes, sha256, added_in_version, uploaded_by, created_at)
     VALUES (?, ?, ?, 'application/pdf', ?, ?, ?, ?, ?)`,
    [materialId, name, rel, buf.length, sha, version, userId, createdAt]
  );
}

async function upsertList(table, col, values, extra = () => ({})) {
  const ids = {};
  for (const v of values) {
    const name = Array.isArray(v) ? v[0] : v;
    const row = await one(`SELECT id FROM ${table} WHERE ${col} = ?`, [name]);
    if (row) ids[name] = row.id;
    else {
      const e = extra(v);
      const cols = [col, ...Object.keys(e)];
      const r = await query(`INSERT INTO ${table} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, [name, ...Object.values(e)]);
      ids[name] = r.insertId;
    }
  }
  return ids;
}

function slugName(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
}

export async function seedDemo(log = console.log) {
  await ensureLocalAccounts(log);
  const subj = await upsertList('subjects', 'name', SUBJECTS, (v) => ({ code: v[1] }));
  const grades = await upsertList('grades', 'name', GRADES, (v) => ({ graad: v[1], sort_order: v[2] }));
  const streams = await upsertList('streams', 'name', STREAMS, (v) => ({ code: v[1] }));
  const years = await upsertList('school_years', 'label', YEARS);
  await query("UPDATE school_years SET is_current = (label = '2026-2027')");
  const types = Object.fromEntries((await query('SELECT id, name FROM material_types')).map((r) => [r.name, r.id]));
  const cats = Object.fromEntries((await query('SELECT id, name FROM tag_categories')).map((r) => [r.name, r.id]));
  const tags = {};
  for (const [cat, names] of Object.entries(TAGS)) {
    for (const n of names) {
      const row = await one('SELECT id FROM tags WHERE name = ?', [n.toLowerCase()]);
      tags[n] = row ? row.id : (await query('INSERT INTO tags (category_id, name) VALUES (?, ?)', [cats[cat], n.toLowerCase()])).insertId;
    }
  }

  const users = [];
  for (const [first, last, role, subjects] of TEACHERS) {
    const sso = `demo.${slugName(first)}.${slugName(last)}`;
    let u = await one('SELECT id FROM users WHERE sso_username = ?', [sso]);
    if (!u) {
      const r = await query(
        `INSERT INTO users (sso_username, first_name, last_name, email, role, is_demo, last_login)
         VALUES (?, ?, ?, NULL, ?, 1, NOW() - INTERVAL FLOOR(RAND()*40) DAY)`,
        [sso, first, last, role]
      );
      u = { id: r.insertId };
      for (const s of subjects || []) await query('INSERT IGNORE INTO user_subjects (user_id, subject_id) VALUES (?, ?)', [u.id, subj[s]]);
    }
    users.push({ id: u.id, subjects: subjects || [] });
  }
  const leerkracht = await one("SELECT id FROM users WHERE username = 'leerkracht'");
  const nick = await one("SELECT id FROM users WHERE username = 'nick'");

  // deterministische pseudo-random zodat de demo telkens gelijk is
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];

  const sharedPdf = makePdf(['Formularium wet van Ohm', 'U = R x I     P = U x I', 'Demo-bestand Proefwerkenarchief']);
  let count = 0;
  for (const [i, [title, subject, grade, year, type, lang, tagList, streamList, status, desc]] of MATERIALS.entries()) {
    const author = i === 2 || i === 16 ? leerkracht : pick(users);
    const yearStart = Number(year.slice(0, 4));
    const created = new Date(Date.UTC(yearStart, 8 + Math.floor(rnd() * 9), 1 + Math.floor(rnd() * 27)));
    if (created > new Date()) created.setUTCFullYear(created.getUTCFullYear() - 1);
    const updated = new Date(created.getTime() + Math.floor(rnd() * 60) * 86400000);
    await tx(async (q) => {
      const r = await q(
        `INSERT INTO materials (title, description, usage_tips, subject_id, grade_id, school_year_id, type_id, language_code,
                                author_id, status, needs_review, reviewed_by, reviewed_at, current_version, created_at, updated_at, archived_at, download_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
        [
          title, desc || null,
          i % 4 === 0 ? 'Tip: laat leerlingen eerst de voorbeeldoefening maken. Reken 50 minuten.' : null,
          subj[subject], grades[grade], years[year], types[type], lang, author.id, status,
          i % 5 === 1 ? 1 : 0, i % 5 === 1 ? null : nick.id, i % 5 === 1 ? null : updated,
          created, updated, status === 'gearchiveerd' ? updated : null, Math.floor(rnd() * 40),
        ]
      );
      const id = r.insertId;
      for (const t of tagList) await q('INSERT IGNORE INTO material_tags (material_id, tag_id) VALUES (?, ?)', [id, tags[t]]);
      for (const s of streamList) await q('INSERT IGNORE INTO material_streams (material_id, stream_id) VALUES (?, ?)', [id, streams[s]]);
      const fname = `${slugName(title).slice(0, 60)}.pdf`;
      // twee materialen delen bewust hetzelfde bestand → verschijnt bij "dubbele uploads"
      const buf = i === 5 || i === 32 ? sharedPdf : makePdf([title, `${subject} - ${grade} - ${year}`, `Type: ${type}`, 'Fictief demomateriaal - geen echte leerlinggegevens.']);
      await writeFileRow(q, id, fname, buf, 1, author.id, created);
      if (type === 'Proefwerk' && i % 3 === 0) {
        await writeFileRow(q, id, `verbetersleutel-${fname}`, makePdf([`Verbetersleutel: ${title}`]), 1, author.id, created);
      }
      await recordVersion(q, id, 1, author.id, 'Eerste versie (demo)');
      await q('UPDATE material_versions SET created_at = ? WHERE material_id = ?', [created, id]);

      // "nog in gebruik": recent materiaal wordt door meer collega's gebruikt
      const recent = yearStart >= 2024 && status === 'gepubliceerd';
      const nUsers = recent ? Math.floor(rnd() * 5) : 0;
      const shuffled = [...users].sort(() => rnd() - 0.5).slice(0, nUsers);
      for (const u of shuffled) {
        await q('INSERT IGNORE INTO material_users (material_id, user_id, since) VALUES (?, ?, ?)', [id, u.id, updated]);
        await q("INSERT INTO material_usage_events (material_id, user_id, event, at) VALUES (?, ?, 'in_gebruik', ?)", [id, u.id, updated]);
      }
      if (recent && i % 3 === 0 && leerkracht) {
        await q('INSERT IGNORE INTO material_users (material_id, user_id, since) VALUES (?, ?, ?)', [id, leerkracht.id, updated]);
      }
      if (i % 7 === 0 && leerkracht) await q('INSERT IGNORE INTO favorites (user_id, material_id) VALUES (?, ?)', [leerkracht.id, id]);
      if (i === 0) {
        await q('INSERT INTO material_comments (material_id, user_id, body, created_at) VALUES (?, ?, ?, ?)', [
          id, pick(users).id, 'Vraag 4 bleek erg moeilijk voor 3 STEM. Ik heb er een tussenstap bij gezet in mijn versie.', updated,
        ]);
      }
    });
    count++;
  }
  log(`[seed] ${count} demomaterialen, ${TEACHERS.length} fictieve leerkrachten aangemaakt.`);
  await seedClasses(log);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  (async () => {
    await waitForDb();
    await migrate();
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM materials');
    if (Number(n) && !process.argv.includes('--force')) {
      console.log(`[seed] Er staan al ${n} materialen in de database. Gebruik --force om toch demodata toe te voegen.`);
    } else await seedDemo();
    await closePool();
  })().catch((err) => {
    console.error('[seed] mislukt:', err);
    process.exit(1);
  });
}
