import http from 'node:http';
import fs from 'node:fs';
import { config, assertConfig, smartschoolConfigured } from './config.js';
import { waitForDb, query } from './db.js';
import { migrate } from './migrate.js';
import { ensureLocalAccounts } from './bootstrap.js';
import { createHandler } from './app.js';
import { VERSION } from './routes/core.js';

async function main() {
  const problems = assertConfig();
  if (problems.length) {
    for (const p of problems) console.error(`[config] ${p}`);
    process.exit(1);
  }
  fs.mkdirSync(config.dataDir, { recursive: true });
  console.log(`[start] Proefwerkenarchief v${VERSION} — wachten op database ${config.db.host}…`);
  await waitForDb();
  await migrate();
  if (config.localLogin) {
    await ensureLocalAccounts();
    console.warn('[let op] LOCAL_LOGIN=1: lokale test-accounts zijn actief. Zet dit uit in productie.');
  }
  if (config.seedDemo) {
    const [{ n }] = await query('SELECT COUNT(*) AS n FROM materials');
    const { seedDemo, seedClasses } = await import('./seed.js');
    if (!Number(n)) await seedDemo();
    else await seedClasses(); // bestaande demo-installatie (v1.0.0) aanvullen met klassen
  }
  console.log(`[start] Smartschool-aanmelding: ${smartschoolConfigured() ? 'actief' : 'NIET geconfigureerd (SS_* leeg)'}`);

  const server = http.createServer(createHandler());
  server.requestTimeout = 10 * 60 * 1000; // grote uploads
  server.listen(config.port, () => console.log(`[start] luistert op poort ${config.port}`));

  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch((err) => {
  console.error('[start] mislukt:', err);
  process.exit(1);
});
