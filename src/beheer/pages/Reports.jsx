import React from 'react';
import { Icon } from '../../shared/ui.jsx';

const REPORTS = [
  ['materials', 'Volledig overzicht materiaal', 'Alle niet-verwijderde materialen met metadata, tags, status, gebruik en downloads.'],
  ['subjects', 'Aantallen per vak', 'Totaal, gepubliceerd, concept en gearchiveerd per vak, plus "in gebruik"-koppelingen.'],
  ['usage', 'Nog in gebruik', 'Welke leerkracht gebruikt welk materiaal nog (sinds wanneer).'],
  ['missing', 'Ontbrekende metadata', 'Materiaal zonder omschrijving, tags, bestanden of andere velden.'],
  ['unused', 'Ongebruikt materiaal', 'Volgens de huidige archiefregel.'],
  ['audit', 'Auditlog', 'Laatste 50 000 beheeracties.'],
];

export default function Reports() {
  return (
    <>
      <div className="page-head"><div><h1>Rapporten (CSV)</h1><p className="sub">CSV met puntkomma als scheidingsteken en UTF-8 — opent rechtstreeks correct in Excel. Elke export wordt gelogd.</p></div></div>
      <div className="grid-2">
        {REPORTS.map(([k, t, d]) => (
          <div key={k} className="panel row" style={{ alignItems: 'flex-start' }}>
            <div style={{ flex: 1, minWidth: 200 }}>
              <h2 style={{ fontSize: '1.05rem' }}>{t}</h2>
              <p className="muted small" style={{ margin: 0 }}>{d}</p>
            </div>
            <a className="btn btn-primary" href={`/api/admin/export/${k}.csv`}><Icon name="download" /> Download</a>
          </div>
        ))}
      </div>
    </>
  );
}
