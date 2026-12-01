import { query } from './db.js';
import { clientIp } from './lib/http.js';

/** Schrijft een regel in de auditlog. Fouten in de auditlog breken de actie nooit af. */
export async function audit(req, action, entity = null, entityId = null, detail = null) {
  const actor = req?.actor;
  try {
    await query(
      `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, detail, ip)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        actor?.id ?? null,
        actor?.name ?? null,
        action,
        entity,
        entityId == null ? null : String(entityId),
        detail ? JSON.stringify(detail) : null,
        req ? clientIp(req) : null,
      ]
    );
  } catch (err) {
    console.error('[audit] kon niet loggen:', err.message);
  }
}
