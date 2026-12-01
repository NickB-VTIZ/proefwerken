import React, { useState } from 'react';
import { api } from '../../shared/api.js';
import { useApi, Spinner, Notice, Empty, ConfirmModal, useToast, Icon } from '../../shared/ui.jsx';
import { fmtDateTime } from '../../shared/format.js';

export default function Trash() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/api/admin/materials?view=trash');
  const [purge, setPurge] = useState(null);
  const restore = async (m) => {
    try {
      await api(`/api/admin/materials/${m.id}/restore`, { method: 'POST' });
      toast(`"${m.title}" is hersteld.`);
      reload();
    } catch (e) {
      toast(e.message, 'err');
    }
  };
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Prullenbak</h1>
          <p className="sub">Verwijderd materiaal blijft hier herstelbaar. Definitief wissen verwijdert ook de bestanden van de server en kan niet ongedaan worden (behalve via een back-up).</p>
        </div>
      </div>
      {loading && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (data.items.length ? (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Titel</th><th>Vak</th><th>Auteur</th><th>Verwijderd</th><th>Door</th><th>Acties</th></tr></thead>
            <tbody>
              {data.items.map((m) => (
                <tr key={m.id}>
                  <td><a className="title" href={`/materiaal/${m.id}`} target="_blank" rel="noopener">{m.title}</a></td>
                  <td>{m.subject || '—'}</td><td>{m.author || '—'}</td>
                  <td className="nowrap">{fmtDateTime(m.deleted_at)}</td><td>{m.deleted_by || '—'}</td>
                  <td className="nowrap">
                    <button className="btn btn-sm" onClick={() => restore(m)}><Icon name="restore" /> Herstellen</button>{' '}
                    <button className="btn btn-sm" style={{ color: 'var(--danger)' }} onClick={() => setPurge(m)}><Icon name="trash" /> Definitief wissen</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <div className="panel"><Empty icon="trash" title="De prullenbak is leeg." /></div>)}
      {purge && (
        <ConfirmModal title="Definitief wissen?" danger confirmLabel="Definitief wissen" typeToConfirm={purge.title} onClose={() => setPurge(null)}
          onConfirm={async ({ typed }) => { await api(`/api/admin/materials/${purge.id}/purge`, { method: 'POST', body: { confirmTitle: typed } }); toast('Definitief verwijderd.'); reload(); }}>
          <Notice kind="err">Het materiaal, alle versies, bestanden, opmerkingen en "in gebruik"-koppelingen worden permanent verwijderd. De actie wordt gelogd.</Notice>
        </ConfirmModal>
      )}
    </>
  );
}
