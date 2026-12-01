import React, { useEffect, useState } from 'react';
import { api } from '../../shared/api.js';
import { useApi, Spinner, Notice, useToast, ConfirmModal } from '../../shared/ui.jsx';

export default function Rules() {
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/api/admin/settings');
  const [v, setV] = useState({});
  const [preview, setPreview] = useState(null);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => data && setV(data), [data]);

  const save = async (e) => {
    e.preventDefault();
    try {
      await api('/api/admin/settings', { method: 'PUT', body: { unused_after_months: Number(v.unused_after_months), stale_after_months: Number(v.stale_after_months) } });
      toast('Archiefregels opgeslagen.');
      setPreview(null);
      reload();
    } catch (err) {
      toast(err.message, 'err');
    }
  };
  const dryRun = async () => setPreview(await api('/api/admin/rules/archive-unused', { method: 'POST', body: { dryRun: true } }));

  if (loading) return <Spinner />;
  if (error) return <Notice kind="err">{error.message}</Notice>;
  return (
    <>
      <div className="page-head"><div><h1>Archiefregels</h1><p className="sub">Bepaal wanneer materiaal als ongebruikt of verouderd geldt. Archiveren gebeurt nooit automatisch: jij beslist.</p></div></div>
      <form className="panel stack" onSubmit={save} style={{ maxWidth: 720 }}>
        <label className="field">
          <span className="label">Ongebruikt na (maanden)</span>
          <input type="number" min="3" max="120" value={v.unused_after_months || ''} onChange={(e) => setV({ ...v, unused_after_months: e.target.value })} />
          <div className="hint">Niemand meldt "nog in gebruik" en er waren geen downloads of wijzigingen in deze periode.</div>
        </label>
        <label className="field">
          <span className="label">Verouderd na (maanden zonder wijziging)</span>
          <input type="number" min="6" max="240" value={v.stale_after_months || ''} onChange={(e) => setV({ ...v, stale_after_months: e.target.value })} />
          <div className="hint">Signaal om het materiaal te laten nakijken door de vakgroep.</div>
        </label>
        <div><button className="btn btn-primary">Opslaan</button></div>
      </form>

      <section className="panel" style={{ maxWidth: 720 }}>
        <h2>Regel toepassen: ongebruikt materiaal archiveren</h2>
        <p className="muted">Bekijk eerst welk gepubliceerd materiaal onder de regel valt. Gearchiveerd materiaal blijft raadpleegbaar en kan hersteld worden.</p>
        <button className="btn" onClick={dryRun}>Voorbeeld tonen</button>
        {preview && (
          <div style={{ marginTop: '1rem' }}>
            <p><strong>{preview.items.length}</strong> materia(a)l(en) zouden gearchiveerd worden.</p>
            <ul className="small">{preview.items.slice(0, 30).map((m) => <li key={m.id}>{m.title} <span className="muted">({m.subject}, {m.schoolYear})</span></li>)}</ul>
            {preview.items.length > 0 && <button className="btn btn-primary" onClick={() => setConfirm(true)}>Deze {preview.items.length} archiveren</button>}
          </div>
        )}
      </section>
      {confirm && (
        <ConfirmModal title="Archiefregel toepassen?" confirmLabel="Archiveren" onClose={() => setConfirm(false)}
          onConfirm={async () => {
            const r = await api('/api/admin/rules/archive-unused', { method: 'POST', body: { dryRun: false, ids: preview.items.map((m) => m.id) } });
            toast(`${r.archived} materia(a)l(en) gearchiveerd.`);
            setPreview(null);
          }}>
          <p>Elke archivering komt in de versiegeschiedenis en de auditlog.</p>
        </ConfirmModal>
      )}
    </>
  );
}
