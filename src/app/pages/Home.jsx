import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApi, Spinner, Icon, Empty, Notice } from '../../shared/ui.jsx';
import { useAuth, useLookups } from '../context.js';
import MaterialCard from '../MaterialCard.jsx';

function Section({ title, items, more, emptyText }) {
  return (
    <section>
      <div className="section-title">
        <h2>{title}</h2>
        {more && <Link to={more}>Alles bekijken →</Link>}
      </div>
      {items?.length ? (
        <div className="cards">{items.map((m) => <MaterialCard key={m.id} m={m} />)}</div>
      ) : (
        <div className="panel"><Empty title={emptyText} /></div>
      )}
    </section>
  );
}

export default function Home() {
  const { user } = useAuth();
  const lookups = useLookups();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const { data, loading, error } = useApi('/api/home');

  const submit = (e) => {
    e.preventDefault();
    nav(`/zoeken${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  };
  const currentYear = lookups?.schoolYears.find((y) => y.isCurrent);

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <h1 id="hero-title">Welkom, {user.firstName || user.name}</h1>
            <p className="muted" style={{ marginBottom: '1rem' }}>
              Zoek in proefwerken, toetsen, taken en verbetersleutels van alle vakgroepen.
            </p>
          </div>
          <Link to="/materiaal/nieuw" className="btn btn-primary btn-lg">
            <Icon name="plus" /> Materiaal toevoegen
          </Link>
        </div>
        <form className="searchbar" role="search" onSubmit={submit}>
          <label className="sr-only" htmlFor="home-q">Zoeken</label>
          <div className="input-wrap">
            <Icon name="search" />
            <input id="home-q" type="search" placeholder="Zoek op titel, omschrijving of tag — bv. goniometrie, wet van ohm…"
              value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <button className="btn btn-primary btn-lg">Zoeken</button>
        </form>
        <div className="quick" aria-label="Snelle filters">
          {currentYear && <Link className="chip" to={`/zoeken?schoolYear=${currentYear.id}`}>Dit schooljaar ({currentYear.label})</Link>}
          <Link className="chip" to="/zoeken?usedBy=me">Wat ik nog gebruik</Link>
          <Link className="chip" to="/zoeken?sort=usage">Meest gebruikt</Link>
          {lookups?.types.slice(0, 4).map((t) => (
            <Link key={t.id} className="chip" to={`/zoeken?type=${t.id}`}>{t.name}</Link>
          ))}
        </div>
      </section>

      {loading && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (
        <>
          <Section title="Nog in gebruik door mij" items={data.inUse} more={data.inUseTotal > 6 ? '/zoeken?usedBy=me&status=alle' : null}
            emptyText='Je hebt nog geen materiaal gemarkeerd met "Ik gebruik dit nog".' />
          <Section title="Mijn favorieten" items={data.favorites} more={data.favoritesTotal > 6 ? '/zoeken?favorites=1&status=alle' : null}
            emptyText="Nog geen favorieten. Klik op de ster bij een proefwerk." />
          <Section title="Veelgebruikt" items={data.popular} more="/zoeken?sort=usage" emptyText="Nog geen materiaal in gebruik." />
          <Section title="Recent toegevoegd of gewijzigd" items={data.recent} more="/zoeken?sort=recent" emptyText="Nog geen materiaal." />
        </>
      )}
    </>
  );
}
