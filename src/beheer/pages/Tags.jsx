import React, { useState } from 'react';
import { api } from '../../shared/api.js';
import { useApi, Spinner, Notice, Modal, ConfirmModal, useToast, Icon } from '../../shared/ui.jsx';
import { fmtDate } from '../../shared/format.js';

export default function Tags() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/api/admin/tags');
  const cats = useApi('/api/admin/lists/tag-categories').data?.items || [];
  const [filter, setFilter] = useState({ q: '', cat: '' });
  const [edit, setEdit] = useState(null);
  const [merge, setMerge] = useState(null);
  const [del, setDel] = useState(null);
  const [err, setErr] = useState('');

  const items = (data?.items || []).filter((t) => (!filter.cat || String(t.category_id) === filter.cat) && (!filter.q || t.name.includes(filter.q.toLowerCase())));
  const save = async () => {
    setErr('');
    try {
      if (edit.id) await api(`/api/admin/tags/${edit.id}`, { method: 'PUT', body: { name: edit.name, categoryId: edit.category_id } });
      else await api('/api/admin/tags', { method: 'POST', body: { name: edit.name, categoryId: edit.category_id } });
      toast('Tag opgeslagen.');
      setEdit(null);
      reload();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <>
      <div className="page-head">
        <div><h1>Tags</h1><p className="sub">Verbeter spelling, verplaats vrije tags naar een beheerde categorie of voeg dubbele tags samen.</p></div>
        <span className="spacer" />
        <button className="btn btn-primary" onClick={() => setEdit({ name: '', category_id: cats[0]?.id })}><Icon name="plus" /> Tag toevoegen</button>
      </div>
      <div className="panel row" style={{ marginBottom: '1rem' }}>
        <input type="search" placeholder="Zoek tag" value={filter.q} onChange={(e) => setFilter({ ...filter, q: e.target.value })} style={{ flex: 2, minWidth: 180 }} aria-label="Zoek tag" />
        <select value={filter.cat} onChange={(e) => setFilter({ ...filter, cat: e.target.value })} style={{ flex: 1, minWidth: 160 }} aria-label="Categorie">
          <option value="">Alle categorieën</option>
          {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </div>
      {loading && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Tag</th><th>Categorie</th><th className="num">Gebruikt</th><th>Aangemaakt door</th><th>Acties</th></tr></thead>
            <tbody>
              {items.map((t) => (
                <tr key={t.id}>
                  <td><strong>#{t.name}</strong></td><td>{t.category}</td><td className="num">{t.uses}</td>
                  <td className="small">{t.created_by || '—'} · {fmtDate(t.created_at)}</td>
                  <td className="nowrap">
                    <button className="btn btn-sm" onClick={() => setEdit({ ...t })}><Icon name="edit" /> Bewerken</button>{' '}
                    <button className="btn btn-sm" onClick={() => setMerge({ from: t, into: '' })}>Samenvoegen</button>{' '}
                    <button className="btn btn-sm btn-ghost" onClick={() => setDel(t)} aria-label={`Tag ${t.name} verwijderen`}><Icon name="trash" /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && (
        <Modal title={edit.id ? 'Tag bewerken' : 'Tag toevoegen'} onClose={() => setEdit(null)}
          footer={<><button className="btn" onClick={() => setEdit(null)}>Annuleren</button><button className="btn btn-primary" onClick={save}>Opslaan</button></>}>
          <div className="stack">
            <label className="field"><span className="label">Naam</span><input type="text" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
            <label className="field"><span className="label">Categorie</span>
              <select value={edit.category_id} onChange={(e) => setEdit({ ...edit, category_id: Number(e.target.value) })}>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}{c.is_managed ? ' (keuzelijst)' : ' (vrij)'}</option>)}
              </select>
            </label>
            {err && <Notice kind="err">{err}</Notice>}
          </div>
        </Modal>
      )}
      {merge && (
        <ConfirmModal title={`#${merge.from.name} samenvoegen`} confirmLabel="Samenvoegen" onClose={() => setMerge(null)}
          onConfirm={async () => {
            if (!merge.into) throw new Error('Kies een doeltag.');
            await api(`/api/admin/tags/${merge.from.id}/merge`, { method: 'POST', body: { intoId: Number(merge.into) } });
            toast('Tags samengevoegd.');
            reload();
          }}>
          <p>Alle materialen met <strong>#{merge.from.name}</strong> krijgen de doeltag; daarna wordt #{merge.from.name} verwijderd.</p>
          <label className="field"><span className="label">Doeltag</span>
            <select value={merge.into} onChange={(e) => setMerge({ ...merge, into: e.target.value })}>
              <option value="">— kies —</option>
              {data.items.filter((t) => t.id !== merge.from.id).map((t) => <option key={t.id} value={t.id}>#{t.name} ({t.category})</option>)}
            </select>
          </label>
        </ConfirmModal>
      )}
      {del && (
        <ConfirmModal title={`#${del.name} verwijderen?`} danger confirmLabel="Verwijderen" onClose={() => setDel(null)}
          onConfirm={async () => { await api(`/api/admin/tags/${del.id}`, { method: 'DELETE' }); toast('Tag verwijderd.'); reload(); }}>
          <p>De tag wordt van {del.uses} materia(a)l(en) verwijderd. Het materiaal zelf blijft bestaan.</p>
        </ConfirmModal>
      )}
    </>
  );
}
