import React from 'react';
import { useApi, Spinner, Notice, Empty, StatusBadge } from '../../shared/ui.jsx';

export default function Duplicates() {
  const { data, loading, error } = useApi('/api/admin/materials?view=duplicates');
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Dubbele of gelijkaardige uploads</h1>
          <p className="sub">Op basis van identieke bestandsinhoud (SHA-256) en vrijwel dezelfde titel binnen hetzelfde vak. Beoordeel zelf: archiveer of verwijder overbodige exemplaren.</p>
        </div>
      </div>
      {loading && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && !data.groups.length && <div className="panel"><Empty icon="check" title="Geen dubbels gevonden." /></div>}
      {data?.groups.map((g, i) => (
        <div className="dup-group" key={i}>
          <div className="row" style={{ marginBottom: 6 }}>
            <span className={`badge ${g.kind === 'bestand' ? 'badge-status-concept' : 'badge-review'}`}>{g.kind === 'bestand' ? 'identiek bestand' : 'gelijkaardige titel'}</span>
            <span className="small muted">{g.reason}</span>
          </div>
          <table className="data">
            <thead><tr><th>Titel</th><th>Vak</th><th>Schooljaar</th><th>Auteur</th><th>Status</th></tr></thead>
            <tbody>
              {g.items.map((m) => (
                <tr key={m.id}>
                  <td><a className="title" href={`/materiaal/${m.id}`} target="_blank" rel="noopener">{m.title}</a></td>
                  <td>{m.subject || '—'}</td><td>{m.school_year || '—'}</td><td>{m.author || '—'}</td><td><StatusBadge status={m.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}
