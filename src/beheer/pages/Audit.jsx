import React, { useState } from 'react';
import { qs } from '../../shared/api.js';
import { useApi, Spinner, Notice, Pager, Icon } from '../../shared/ui.jsx';
import { fmtDateTime } from '../../shared/format.js';

export default function Audit() {
  const [f, setF] = useState({ action: '', q: '', page: 1 });
  const [q, setQ] = useState('');
  const { data, loading, error } = useApi(`/api/admin/audit${qs(f)}`);
  return (
    <>
      <div className="page-head">
        <div><h1>Auditlog</h1><p className="sub">Wie heeft wat toegevoegd, gewijzigd, gearchiveerd of verwijderd. Tijden in lokale tijd.</p></div>
        <span className="spacer" />
        <a className="btn" href="/api/admin/export/audit.csv"><Icon name="download" /> CSV</a>
      </div>
      <form className="panel row" style={{ marginBottom: '1rem' }} onSubmit={(e) => { e.preventDefault(); setF({ ...f, q, page: 1 }); }}>
        <select value={f.action} onChange={(e) => setF({ ...f, action: e.target.value, page: 1 })} aria-label="Actie" style={{ flex: 1, minWidth: 180 }}>
          <option value="">Alle acties</option>
          {data?.actions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <input type="search" placeholder="Zoek op gebruiker, details of ID" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 2, minWidth: 200 }} aria-label="Zoeken" />
        <button className="btn btn-primary">Zoeken</button>
      </form>
      {loading && !data && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead><tr><th>Tijdstip</th><th>Gebruiker</th><th>Actie</th><th>Object</th><th>Details</th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id}>
                    <td className="nowrap">{fmtDateTime(a.at)}</td>
                    <td>{a.actor_name || <span className="muted">—</span>}</td>
                    <td><code className="inline">{a.action}</code></td>
                    <td className="nowrap">
                      {a.entity === 'material' && a.entity_id ? <a href={`/materiaal/${a.entity_id}`} target="_blank" rel="noopener">materiaal #{a.entity_id}</a> : `${a.entity || ''} ${a.entity_id ? `#${a.entity_id}` : ''}`}
                    </td>
                    <td className="small" style={{ maxWidth: 420, wordBreak: 'break-word' }}>{a.detail ? JSON.stringify(a.detail) : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager page={data.page} pageSize={50} total={data.total} onPage={(p) => setF({ ...f, page: p })} />
        </>
      )}
    </>
  );
}
