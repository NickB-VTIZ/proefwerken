import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi, Spinner, Icon, Empty, Notice } from '../../shared/ui.jsx';
import { useAuth, useLookups } from '../context.js';
import ResultList from '../ResultList.jsx';

function Section({ title, items, more, empty, showAuthor }) {
  return (
    <section>
      <div className="section-title">
        <h2>{title}</h2>
        {more && <Link to={more}>Alles bekijken →</Link>}
      </div>
      {items?.length ? <ResultList items={items} showAuthor={showAuthor} /> : <div className="panel">{empty}</div>}
    </section>
  );
}

export default function Home() {
  const { user } = useAuth();
  const lookups = useLookups();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const { data, loading, error } = useApi('/api/home');
  const currentYear = lookups?.schoolYears.find((y) => y.isCurrent);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Welkom, {user.firstName || user.name}</h1>
          <p className="sub">Bewaar je proefwerken en vind die van collega's terug.</p>
        </div>
      </div>

      <div className="home-actions">
        <Link to="/materiaal/nieuw" className="big-upload">
          <Icon name="plus" />
          Proefwerk uploaden
          <small>bestand kiezen · vak · klas</small>
        </Link>
        <div className="panel" style={{ margin: 0 }}>
          <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); nav(`/zoeken${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`); }}>
            <label className="sr-only" htmlFor="home-q">Zoeken</label>
            <div className="input-wrap">
              <Icon name="search" />
              <input id="home-q" type="search" placeholder="Zoek een proefwerk…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <button className="btn btn-primary btn-lg">Zoeken</button>
          </form>
          <div className="quick">
            <Link className="chip" to="/mijn">Mijn proefwerken</Link>
            <Link className="chip" to="/mijn?tab=inuse">Wat ik nog gebruik</Link>
            {currentYear && <Link className="chip" to={`/zoeken?schoolYear=${currentYear.id}`}>Dit schooljaar</Link>}
            <Link className="chip" to="/zoeken">Alles doorzoeken</Link>
          </div>
        </div>
      </div>

      {loading && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (
        <>
          <Section title="Mijn proefwerken" items={data.mine} showAuthor={false} more={data.mineTotal > 6 ? '/mijn' : null}
            empty={<Empty icon="folder" title="Je hebt nog niets geüpload.">Klik op <strong>Proefwerk uploaden</strong> om te beginnen.</Empty>} />
          {data.inUse.length > 0 && (
            <Section title="Nog in gebruik door mij" items={data.inUse} more={data.inUseTotal > 6 ? '/mijn?tab=inuse' : null} />
          )}
          <Section title="Recent toegevoegd" items={data.recent} more="/zoeken" empty={<Empty title="Nog geen materiaal." />} />
        </>
      )}
    </>
  );
}
