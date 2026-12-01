// Lokale test-/noodaccounts. Worden enkel aangemaakt als LOCAL_LOGIN=1 en ze nog niet bestaan
// (bestaande wachtwoorden worden nooit overschreven).
import { query, one } from './db.js';
import { hashPassword } from './auth.js';

export const LOCAL_ACCOUNTS = [
  { username: 'nick', password: 'admin', firstName: 'Nick', lastName: 'Bogaerts', role: 'beheerder' },
  { username: 'leerkracht', password: 'vtiz', firstName: 'Test', lastName: 'Leerkracht', role: 'leerkracht' },
];

export async function ensureLocalAccounts(log = console.log) {
  for (const a of LOCAL_ACCOUNTS) {
    const existing = await one('SELECT id FROM users WHERE username = ?', [a.username]);
    if (existing) continue;
    await query('INSERT INTO users (username, password_hash, first_name, last_name, role) VALUES (?, ?, ?, ?, ?)', [
      a.username,
      await hashPassword(a.password),
      a.firstName,
      a.lastName,
      a.role,
    ]);
    log(`[bootstrap] lokaal account aangemaakt: ${a.username} (${a.role})`);
  }
}
