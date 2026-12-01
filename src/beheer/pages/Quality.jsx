import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApi, Spinner, Notice, MaterialTable, Empty } from '../../shared/ui.jsx';
import { BulkBar } from './Materials.jsx';

export default function Quality() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'missing' ? 'missing' : 'review';
  const { data, loading, error, reload } = useApi(`/api/admin/materials?view=${tab}`);
  const [selected, setSelected] = useState(new Set());
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Controle &amp; metadata</h1>
          <p className="sub">Bestanden die nog gecontroleerd moeten worden en materiaal met ontbrekende verplichte of nuttige metadata.</p>
        </div>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'review'} onClick={() => { setSelected(new Set()); setParams({}); }}>Nog te controleren</button>
        <button role="tab" aria-selected={tab === 'missing'} onClick={() => { setSelected(new Set()); setParams({ tab: 'missing' }); }}>Ontbrekende metadata</button>
      </div>
      {tab === 'review' && <BulkBar selected={selected} clear={() => setSelected(new Set())} onDone={reload} actions={[['review', 'Markeer gecontroleerd']]} />}
      {loading && !data && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (data.items.length ? (
        <MaterialTable items={data.items} anchor selectable={tab === 'review'} selected={selected} onSelect={setSelected}
          extraCols={tab === 'missing' ? [{ label: 'Ontbreekt', render: (m) => <span className="badge badge-status-concept">{m.missing.join(', ')}</span> }] : []} />
      ) : <div className="panel"><Empty icon="check" title={tab === 'review' ? 'Niets meer te controleren.' : 'Alle metadata is volledig.'} /></div>)}
    </>
  );
}
