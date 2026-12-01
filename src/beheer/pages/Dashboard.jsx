import React from 'react';
import { Link } from 'react-router-dom';
import { useApi, Spinner, Notice, MaterialTable } from '../../shared/ui.jsx';
import { fmtBytes, fmtDateTime, ROLE_LABELS, STATUS_LABELS } from '../../shared/format.js';

/** Eén reeks, één kleur: horizontale balken met directe waardelabels en hover-tooltip (title). */
export function BarList({ data, label }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <figure style={{ margin: 0 }}>
      <ul className="bars" aria-label={label}>
        {data.map((d) => (
          <li key={d.label} title={`${d.label}: ${d.value}`}>
            <span className="lbl">{d.label}</span>
            <span className="track"><span className="bar" style={{ width: `${(d.value / max) * 100}%` }} /></span>
            <span className="val">{d.value}</span>
          </li>
        ))}
      </ul>
      {!data.length && <p className="muted small">Geen gegevens.</p>}
    </figure>
  );
}

const Kpi = ({ v, l, to, attn }) => {
  const inner = (<><div className="v">{v}</div><div className="l">{l}</div></>);
  return to ? <Link className={`kpi${attn ? ' attn' : ''}`} to={to}>{inner}</Link> : <div className="kpi">{inner}</div>;
};

export default function Dashboard() {
  const { data: d, loading, error } = useApi('/api/admin/dashboard');
  if (loading) return <Spinner />;
  if (error) return <Notice kind="err">{error.message}</Notice>;
  const t = d.totals;
  return (
    <>
      <div className="page-head"><div><h1>Dashboard</h1><p className="sub">Overzicht van het archief en wat aandacht vraagt.</p></div></div>
      <div className="kpis">
        <Kpi v={t.materials} l="materialen (excl. prullenbak)" to="/materiaal" />
        <Kpi v={t.files} l={`bestanden · ${fmtBytes(t.storageBytes)}`} />
        <Kpi v={t.inUseLinks} l='"nog in gebruik"-koppelingen' />
        <Kpi v={t.downloads} l="downloads in totaal" />
        <Kpi v={t.needsReview} l="ter controle" to="/controle" attn={t.needsReview > 0} />
        <Kpi v={t.missingMetadata} l="met ontbrekende metadata" to="/controle?tab=missing" attn={t.missingMetadata > 0} />
        <Kpi v={t.unused} l={`ongebruikt > ${d.unusedAfterMonths} maanden`} to="/ongebruikt" attn={t.unused > 0} />
        <Kpi v={t.trash} l="in prullenbak" to="/prullenbak" />
      </div>

      <div className="grid-2">
        <section className="panel"><h2>Per vak</h2><BarList data={d.bySubject} label="Aantal materialen per vak" /></section>
        <section className="panel">
          <h2>Per status</h2>
          <BarList data={d.byStatus.map((s) => ({ ...s, label: STATUS_LABELS[s.label] || s.label }))} label="Aantal per status" />
          <h2 style={{ marginTop: '1.25rem' }}>Per schooljaar</h2>
          <BarList data={d.bySchoolYear} label="Aantal per schooljaar" />
        </section>
        <section className="panel"><h2>Per leerjaar</h2><BarList data={d.byGrade} label="Aantal per leerjaar" /></section>
        <section className="panel"><h2>Per type</h2><BarList data={d.byType} label="Aantal per type" /></section>
      </div>

      <section className="panel" style={{ marginTop: '1rem' }}>
        <div className="panel-head"><h2>Meest gebruikt materiaal</h2><span className="spacer" /><Link to="/rapporten">Exporteren</Link></div>
        <MaterialTable items={d.topUsed} anchor />
      </section>

      <div className="grid-2" style={{ marginTop: '1rem' }}>
        <section className="panel">
          <h2>Gebruikers</h2>
          <table className="data">
            <thead><tr><th>Rol</th><th className="num">Accounts</th><th className="num">Actief (30 d)</th></tr></thead>
            <tbody>{d.users.map((u) => <tr key={u.role}><td>{ROLE_LABELS[u.role]}</td><td className="num">{u.count}</td><td className="num">{u.active30}</td></tr>)}</tbody>
          </table>
          <p className="small muted" style={{ marginTop: 8 }}>Demo-accounts niet meegeteld. <Link to="/gebruikers">Gebruikersbeheer →</Link></p>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Recente activiteit</h2><span className="spacer" /><Link to="/auditlog">Volledige auditlog →</Link></div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="small">
            {d.recentAudit.map((a) => (
              <li key={a.id} style={{ padding: '0.35rem 0', borderBottom: '1px solid var(--border)' }}>
                <strong>{a.actor_name || 'systeem'}</strong> · <code className="inline">{a.action}</code>
                {a.entity_id && <> · {a.entity} #{a.entity_id}</>}
                <div className="muted">{fmtDateTime(a.at)}</div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
