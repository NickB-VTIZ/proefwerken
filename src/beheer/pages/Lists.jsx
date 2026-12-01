import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../../shared/api.js';
import { useApi, Spinner, Notice, Modal, ConfirmModal, useToast, Icon } from '../../shared/ui.jsx';

const META = {
  classes: { title: 'Klassen', sub: 'Leerkrachten kiezen bij uploaden voor welke klas(sen) het proefwerk is. Leerjaar en richting worden uit de klas afgeleid.' },
  periods: { title: 'Periodes', sub: 'Trimesters, examenperiodes… (optioneel bij uploaden).' },
  subjects: { title: 'Vakken', sub: 'Vakken waarvoor materiaal kan worden ingediend.' },
  streams: { title: 'Richtingen', sub: 'Studierichtingen (optioneel per materiaal, meerdere mogelijk).' },
  grades: { title: 'Leerjaren', sub: 'Leerjaren met hun graad (1–3). De volgorde bepaalt de sortering.' },
  'school-years': { title: 'Schooljaren', sub: 'Vorm 2025-2026. Markeer één schooljaar als huidig (standaard bij uploaden).' },
  types: { title: 'Types materiaal', sub: 'Proefwerk, toets, taak, examen, remediëring, verbetersleutel…' },
  'tag-categories': { title: 'Tagcategorieën', sub: 'Beheerde keuzelijsten (enkel beheerders voegen waarden toe) of vrije tags (iedereen).' },
};
const BOOL = ['is_active', 'is_current', 'is_managed'];
const NUM = ['graad', 'sort_order'];

function EditRow({ kind, columns, refs = {}, row, onClose, onSaved }) {
  const toast = useToast();
  const [v, setV] = useState(() => Object.fromEntries(Object.keys(columns).map((c) => [c, row ? row[c] ?? '' : c === 'is_active' ? 1 : c === 'sort_order' ? 0 : ''])));
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    const body = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, BOOL.includes(k) ? Boolean(Number(x)) : NUM.includes(k) || refs[k] ? (x === '' || x == null ? null : Number(x)) : x]));
    try {
      await api(`/api/admin/lists/${kind}${row ? `/${row.id}` : ''}`, { method: row ? 'PUT' : 'POST', body });
      toast('Opgeslagen.');
      onSaved();
      onClose();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <Modal title={row ? 'Bewerken' : 'Toevoegen'} onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Annuleren</button><button className="btn btn-primary" onClick={save}>Opslaan</button></>}>
      <div className="stack">
        {Object.entries(columns).map(([c, label]) =>
          BOOL.includes(c) ? (
            <label key={c} className="checkbox">
              <input type="checkbox" checked={Boolean(Number(v[c]))} onChange={(e) => setV({ ...v, [c]: e.target.checked ? 1 : 0 })} />
              <span>{label}</span>
            </label>
          ) : refs[c] ? (
            <label key={c} className="field">
              <span className="label">{label}</span>
              <select value={v[c] ?? ''} onChange={(e) => setV({ ...v, [c]: e.target.value })}>
                <option value="">— geen —</option>
                {refs[c].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          ) : (
            <label key={c} className="field">
              <span className="label">{label}</span>
              <input type={NUM.includes(c) ? 'number' : 'text'} value={v[c] ?? ''} onChange={(e) => setV({ ...v, [c]: e.target.value })} />
            </label>
          )
        )}
        {err && <Notice kind="err">{err}</Notice>}
      </div>
    </Modal>
  );
}

export default function Lists() {
  const { kind } = useParams();
  const meta = META[kind] || { title: kind };
  const toast = useToast();
  const { data, loading, error, reload } = useApi(`/api/admin/lists/${kind}`);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const cols = data?.columns || {};
  const refs = data?.refs || {};
  const refName = (c, id) => refs[c]?.find((o) => o.id === id)?.name;
  const toggleActive = async (r) => {
    try {
      await api(`/api/admin/lists/${kind}/${r.id}`, { method: 'PUT', body: { is_active: !r.is_active } });
      reload();
    } catch (e) {
      toast(e.message, 'err');
    }
  };
  return (
    <>
      <div className="page-head">
        <div><h1>{meta.title}</h1><p className="sub">{meta.sub}</p></div>
        <span className="spacer" />
        <button className="btn btn-primary" onClick={() => setEdit('new')}><Icon name="plus" /> Toevoegen</button>
      </div>
      {loading && !data && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                {Object.entries(cols).map(([c, l]) => <th key={c}>{l}</th>)}
                <th className="num">In gebruik</th><th>Acties</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((r) => (
                <tr key={r.id} style={r.is_active === 0 ? { opacity: 0.55 } : undefined}>
                  {Object.keys(cols).map((c) => (
                    <td key={c}>{BOOL.includes(c) ? (r[c] ? 'ja' : 'nee') : refs[c] ? refName(c, r[c]) || '—' : r[c] ?? '—'}</td>
                  ))}
                  <td className="num">{r.usage}</td>
                  <td className="nowrap">
                    <button className="btn btn-sm" onClick={() => setEdit(r)}><Icon name="edit" /> Bewerken</button>{' '}
                    {'is_active' in cols && <button className="btn btn-sm" onClick={() => toggleActive(r)}>{r.is_active ? 'Deactiveren' : 'Activeren'}</button>}{' '}
                    <button className="btn btn-sm btn-ghost" disabled={r.usage > 0} title={r.usage > 0 ? 'Nog in gebruik — deactiveer in plaats van te verwijderen' : ''} onClick={() => setDel(r)}>
                      <Icon name="trash" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <EditRow kind={kind} columns={cols} refs={refs} row={edit === 'new' ? null : edit} onClose={() => setEdit(null)} onSaved={reload} />}
      {del && (
        <ConfirmModal title="Verwijderen?" danger confirmLabel="Verwijderen" onClose={() => setDel(null)}
          onConfirm={async () => { await api(`/api/admin/lists/${kind}/${del.id}`, { method: 'DELETE' }); toast('Verwijderd.'); reload(); }}>
          <p>"{del.name || del.label}" wordt verwijderd. Dit kan enkel omdat het nergens gebruikt wordt.</p>
        </ConfirmModal>
      )}
    </>
  );
}
