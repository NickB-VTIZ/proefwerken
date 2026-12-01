import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi, Spinner, Notice, MaterialTable, Empty } from '../../shared/ui.jsx';
import { fmtRelative } from '../../shared/format.js';
import { BulkBar } from './Materials.jsx';

export default function Unused() {
  const [tab, setTab] = useState('unused');
  const { data, loading, error, reload } = useApi(`/api/admin/materials?view=${tab}`);
  const [selected, setSelected] = useState(new Set());
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Ongebruikt &amp; verouderd</h1>
          <p className="sub">
            Hulpmiddel om actueel materiaal zichtbaar te houden — geen beoordeling van leerkrachten. De termijnen stel je in bij <Link to="/archiefregels">archiefregels</Link>.
          </p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'unused'} onClick={() => { setTab('unused'); setSelected(new Set()); }}>Door niemand meer gebruikt</button>
        <button role="tab" aria-selected={tab === 'stale'} onClick={() => { setTab('stale'); setSelected(new Set()); }}>Lang niet bijgewerkt</button>
      </div>
      {data?.months && (
        <p className="small muted">
          {tab === 'unused'
            ? `Niet gearchiveerd, niemand meldt "nog in gebruik", geen downloads of wijzigingen in de laatste ${data.months} maanden.`
            : `Niet gearchiveerd en niet gewijzigd in de laatste ${data.months} maanden (mogelijk nog wel in gebruik).`}
        </p>
      )}
      <BulkBar selected={selected} clear={() => setSelected(new Set())} onDone={reload} actions={[['archive', 'Archiveren']]} />
      {loading && !data && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (data.items.length ? (
        <MaterialTable items={data.items} anchor selectable selected={selected} onSelect={setSelected}
          extraCols={tab === 'unused' ? [{ label: 'Laatste activiteit', render: (m) => <span className="nowrap">{m.lastActivity ? fmtRelative(m.lastActivity) : 'nooit'}</span> }] : []} />
      ) : <div className="panel"><Empty icon="check" title="Niets gevonden." /></div>)}
    </>
  );
}
