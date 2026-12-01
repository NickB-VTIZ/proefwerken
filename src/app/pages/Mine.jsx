import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApi, Spinner, Icon, Empty, Notice, Pager } from '../../shared/ui.jsx';
import ResultList from '../ResultList.jsx';

const TABS = [
  { key: 'mine', label: 'Mijn uploads', query: 'mine=1&status=alle', empty: 'Je hebt nog geen materiaal toegevoegd.' },
  { key: 'inuse', label: 'Ik gebruik nog', query: 'usedBy=me&status=alle', empty: 'Je hebt nog niets gemarkeerd met "Ik gebruik dit nog".' },
  { key: 'fav', label: 'Favorieten', query: 'favorites=1&status=alle', empty: 'Nog geen favorieten.' },
];

export default function Mine() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.find((t) => t.key === params.get('tab')) || TABS[0];
  const [page, setPage] = useState(1);
  const { data, loading, error } = useApi(`/api/materials?${tab.query}&pageSize=50&page=${page}`);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Mijn proefwerken</h1>
          <p className="sub">Wat je zelf deelde, wat je nog gebruikt en je favorieten.</p>
        </div>
        <span className="spacer" />
        <Link to="/materiaal/nieuw" className="btn btn-primary"><Icon name="plus" /> Proefwerk uploaden</Link>
      </div>
      <div className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.key} role="tab" aria-selected={t.key === tab.key} onClick={() => { setPage(1); setParams({ tab: t.key }); }}>
            {t.label}
          </button>
        ))}
      </div>
      {tab.key === 'inuse' && (
        <div style={{ marginBottom: '1rem' }}>
          <Notice kind="info">Gebruik je iets niet meer? Open het materiaal en klik op "Ik gebruik dit niet meer". Zo blijft het overzicht voor je collega's actueel.</Notice>
        </div>
      )}
      {loading && !data && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (data.items.length ? (
        <>
          <ResultList items={data.items} showAuthor={tab.key !== 'mine'} />
          <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
        </>
      ) : (
        <div className="panel"><Empty title={tab.empty} /></div>
      ))}
    </>
  );
}
