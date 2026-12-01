import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../shared/api.js';
import { useApi, Spinner, Empty, MaterialTable, Notice, useToast } from '../../shared/ui.jsx';
import { useAuth } from '../context.js';

export default function Vakgroep() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useApi('/api/vakgroep');
  const [tab, setTab] = useState('review');
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <Spinner />;
  if (error) return <Notice kind="err">{error.message}</Notice>;

  const review = async (id) => {
    setBusy(true);
    try {
      await api(`/api/materials/${id}/review`, { method: 'POST' });
      toast('Gemarkeerd als gecontroleerd.');
      reload();
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const lists = {
    review: { label: `Ter controle (${data.review.length})`, items: data.review, empty: 'Alles is gecontroleerd.', hint: 'Nieuwe of door de auteur gewijzigde uploads. Controleer metadata en tags, en of er geen persoonsgegevens in staan.' },
    concepts: { label: `Concepten (${data.concepts.length})`, items: data.concepts, empty: 'Geen concepten.', hint: 'Nog niet gepubliceerd materiaal binnen jouw vakken.' },
    missing: { label: `Onvolledige metadata (${data.missing.length})`, items: data.missing, empty: 'Alle metadata is volledig.', hint: 'Materiaal zonder omschrijving, tags of andere gegevens. Open het en klik op Bewerken.' },
  };
  const cur = lists[tab];

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Vakgroep</h1>
          <p className="sub">
            {user.role === 'beheerder' ? 'Als beheerder zie je alle vakken.' : `Jij beheert: ${data.subjects.map((s) => s.name).join(', ') || 'nog geen vakken toegewezen'}.`}
          </p>
        </div>
      </div>
      {!data.subjects.length ? (
        <div className="panel"><Empty title="Je hebt nog geen vakken toegewezen gekregen.">Vraag de beheerder om je vakken te koppelen.</Empty></div>
      ) : (
        <>
          <div className="kpis">
            {data.subjects.slice(0, 12).map((s) => (
              <Link key={s.id} className="kpi" to={`/zoeken?subject=${s.id}&status=alle`}>
                <div className="v">{(s.counts.gepubliceerd || 0) + (s.counts.concept || 0)}</div>
                <div className="l">{s.name} · actief{s.counts.gearchiveerd ? ` · ${s.counts.gearchiveerd} gearchiveerd` : ''}</div>
              </Link>
            ))}
          </div>
          <div className="tabs" role="tablist">
            {Object.entries(lists).map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l.label}</button>
            ))}
          </div>
          <p className="muted small">{cur.hint}</p>
          {cur.items.length ? (
            <MaterialTable items={cur.items}
              extraCols={tab === 'review' ? [{ label: 'Actie', render: (m) => <button className="btn btn-sm" disabled={busy} onClick={() => review(m.id)}>Gecontroleerd</button> }] : []} />
          ) : (
            <div className="panel"><Empty icon="check" title={cur.empty} /></div>
          )}
        </>
      )}
    </>
  );
}
