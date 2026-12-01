// Eenvoudige, idempotente migratierunner. Voert alle server/migrations/NNN_*.sql uit die nog
// niet in schema_migrations staan. Elke migratie draait slechts één keer.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { query, waitForDb, closePool } from './db.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

export function splitSql(sql) {
  return sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n')
    .split(/;\s*(?:\n|$)/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function migrate(log = console.log) {
  await query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name VARCHAR(190) PRIMARY KEY,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
  const done = new Set((await query('SELECT name FROM schema_migrations')).map((r) => r.name));
  const files = (await fs.readdir(dir)).filter((f) => /^\d+_.*\.sql$/.test(f)).sort();
  let applied = 0;
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = await fs.readFile(path.join(dir, f), 'utf8');
    for (const stmt of splitSql(sql)) await query(stmt);
    await query('INSERT INTO schema_migrations (name) VALUES (?)', [f]);
    log(`[migrate] toegepast: ${f}`);
    applied++;
  }
  if (!applied) log('[migrate] database is up-to-date');
  return applied;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  waitForDb()
    .then(() => migrate())
    .then(() => closePool())
    .catch((err) => {
      console.error('[migrate] mislukt:', err.message);
      process.exit(1);
    });
}
