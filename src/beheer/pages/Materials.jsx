import React, { useState } from 'react';
import { api, qs } from '../../shared/api.js';
import { useApi, Spinner, Notice, MaterialTable, Pager, Empty, useToast, Icon } from '../../shared/ui.jsx';

export function BulkBar({ selected, actions, onDone, clear }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!selected.size) return null;
  const run = async (action, label) => {
    setBusy(true);
    try {
      const r = await api('/api/admin/materials/bulk', { method: 'POST', body: { ids: [...selected], action } });
      toast(`${label}: ${r.done} materia(a)l(en).`);
      clear();
      onDone();
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="panel row" style={{ padding: '0.6rem 1rem', marginBottom: '0.75rem', position: 'sticky', top: 64, zIndex: 5 }}>
      <strong>{selected.size} geselecteerd</strong>
      {actions.map(([a, label]) => (
        <button key={a} className="btn btn-sm" disabled={busy} onClick={() => run(a, label)}>{label}</button>
      ))}
      <button className="btn btn-sm btn-ghost" onClick={clear}>Selectie wissen</button>
    </div>
  );
}

export default function Materials({ archived }) {
  const lookups = useApi('/api/lookups').data;
  const [f, setF] = useState({ q: '', subject: '', status: '', sort: 'recent', page: 1 });
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(new Set());
  const view = archived ? 'archived' : 'all';
  const { data, loading, error, reload } = useApi(`/api/admin/materials${qs({ view, ...f, pageSize: 50 })}`);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>{archived ? 'Archief' : 'Alle materiaal'}</h1>
          <p className="sub">{archived ? 'Gearchiveerd materiaal blijft raadpleegbaar en kan altijd hersteld worden.' : 'Inclusief concepten van alle leerkrachten. Klik op een titel om de fiche te openen.'}</p>
        </div>
      </div>
      <form className="panel row" onSubmit={(e) => { e.preventDefault(); setF({ ...f, q, page: 1 }); }} style={{ marginBottom: '1rem' }}>
        <input type="search" placeholder="Zoek op titel, omschrijving of tag" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 2, minWidth: 200 }} aria-label="Zoeken" />
        <select value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value, page: 1 })} style={{ flex: 1, minWidth: 160 }} aria-label="Vak">
          <option value="">Alle vakken</option>
          {lookups?.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        {!archived && (
          <select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })} style={{ flex: 1, minWidth: 150 }} aria-label="Status">
            <option value="">Alle statussen</option>
            <option value="concept">Concept</option>
            <option value="gepubliceerd">Gepubliceerd</option>
            <option value="gearchiveerd">Gearchiveerd</option>
          </select>
        )}
        <select value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })} style={{ flex: 1, minWidth: 150 }} aria-label="Sorteren">
          <option value="recent">Recent gewijzigd</option>
          <option value="usage">Meest gebruikt</option>
          <option value="year">Schooljaar</option>
          <option value="alpha">Alfabetisch</option>
        </select>
        <button className="btn btn-primary"><Icon name="search" /> Zoeken</button>
      </form>
      <BulkBar selected={selected} clear={() => setSelected(new Set())} onDone={reload}
        actions={archived ? [['unarchive', 'Herstellen uit archief']] : [['review', 'Markeer gecontroleerd'], ['archive', 'Archiveren'], ['unarchive', 'Herstellen uit archief']]} />
      {loading && !data && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (data.items.length ? (
        <>
          <p className="small muted">{data.total} resultaten</p>
          <MaterialTable items={data.items} anchor selectable selected={selected} onSelect={setSelected} />
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => setF({ ...f, page: p })} />
        </>
      ) : <div className="panel"><Empty title="Geen materiaal gevonden." /></div>)}
    </>
  );
}
