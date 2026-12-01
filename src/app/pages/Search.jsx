import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { qs } from '../../shared/api.js';
import { useApi, Spinner, Icon, Empty, Notice, Pager, MaterialTable } from '../../shared/ui.jsx';
import { useLookups } from '../context.js';
import MaterialCard from '../MaterialCard.jsx';

const MULTI = ['schoolYear', 'subject', 'grade', 'graad', 'stream', 'type', 'language', 'tag', 'author', 'usedBy'];
const getList = (p, k) => (p.get(k) ? p.get(k).split(',').filter(Boolean) : []);

function FilterGroup({ title, name, options, params, setParam, defaultOpen, searchable }) {
  const selected = getList(params, name);
  const [open, setOpen] = useState(defaultOpen || selected.length > 0);
  const [needle, setNeedle] = useState('');
  const shown = needle ? options.filter((o) => o.label.toLowerCase().includes(needle.toLowerCase())) : options;
  const toggle = (v) => {
    const s = new Set(selected);
    s.has(v) ? s.delete(v) : s.add(v);
    setParam(name, [...s].join(','));
  };
  if (!options.length) return null;
  const id = `fg-${name}`;
  return (
    <div className="filter-group">
      <button className="fg-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>{title}{selected.length > 0 && <span className="count">{selected.length}</span>}</span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div id={id}>
          {searchable && options.length > 8 && (
            <input type="search" placeholder={`Zoek ${title.toLowerCase()}…`} value={needle}
              onChange={(e) => setNeedle(e.target.value)} style={{ marginTop: 8, minHeight: 36, padding: '0.3rem 0.6rem' }}
              aria-label={`Zoek in ${title}`} />
          )}
          <div className="filter-opts" role="group" aria-label={title}>
            {shown.map((o) => (
              <label key={o.value}>
                <input type="checkbox" checked={selected.includes(String(o.value))} onChange={() => toggle(String(o.value))} />
                <span>{o.label}</span>
                {o.n !== undefined && <span className="n">{o.n}</span>}
              </label>
            ))}
            {!shown.length && <span className="muted small">Geen resultaten</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export default function Search() {
  const lookups = useLookups();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const view = params.get('view') || 'cards';

  useEffect(() => setQ(params.get('q') || ''), [params]);

  const setParam = (k, v, keepPage = false) => {
    const p = new URLSearchParams(params);
    if (v === '' || v == null) p.delete(k);
    else p.set(k, v);
    if (!keepPage) p.delete('page');
    setParams(p, { replace: k === 'view' });
  };

  const apiQuery = useMemo(() => {
    const o = {};
    for (const k of [...MULTI, 'q', 'sort', 'status', 'page', 'favorites', 'mine']) if (params.get(k)) o[k] = params.get(k);
    o.pageSize = 24;
    return o;
  }, [params]);
  const { data, loading, error } = useApi(`/api/materials${qs(apiQuery)}`);

  const opts = useMemo(() => {
    if (!lookups) return null;
    const tagOpts = (cat) => cat.tags.filter((t) => t.uses > 0).map((t) => ({ value: t.id, label: t.name, n: t.uses }));
    return {
      schoolYear: lookups.schoolYears.map((y) => ({ value: y.id, label: y.label + (y.isCurrent ? ' (huidig)' : '') })),
      subject: lookups.subjects.map((s) => ({ value: s.id, label: s.name })),
      grade: lookups.grades.map((g) => ({ value: g.id, label: g.name })),
      graad: [1, 2, 3].map((g) => ({ value: g, label: `${g}${g === 1 ? 'ste' : 'de'} graad` })),
      stream: lookups.streams.map((s) => ({ value: s.id, label: s.name })),
      type: lookups.types.map((t) => ({ value: t.id, label: t.name })),
      language: lookups.languages.map((l) => ({ value: l.code, label: l.name })),
      author: lookups.authors.map((a) => ({ value: a.id, label: a.name })),
      usedBy: [{ value: 'me', label: 'Ikzelf' }, ...lookups.teachers.map((a) => ({ value: a.id, label: a.name }))],
      tagCats: lookups.tagCategories.map((c) => ({ cat: c, options: tagOpts(c) })),
    };
  }, [lookups]);

  // actieve filters als verwijderbare chips
  const chips = useMemo(() => {
    if (!opts) return [];
    const out = [];
    const labelOf = (k, v) => {
      if (k === 'tag') return '#' + (opts.tagCats.flatMap((c) => c.options).find((o) => String(o.value) === v)?.label || v);
      return opts[k]?.find((o) => String(o.value) === v)?.label || v;
    };
    for (const k of MULTI) for (const v of getList(params, k)) out.push({ k, v, label: labelOf(k, v) });
    if (params.get('favorites')) out.push({ k: 'favorites', v: '1', label: 'Mijn favorieten' });
    if (params.get('mine')) out.push({ k: 'mine', v: '1', label: 'Door mij ingediend' });
    return out;
  }, [params, opts]);

  const removeChip = (c) => {
    if (c.k === 'favorites' || c.k === 'mine') return setParam(c.k, '');
    setParam(c.k, getList(params, c.k).filter((x) => x !== c.v).join(','));
  };
  const clearAll = () => {
    const p = new URLSearchParams();
    if (params.get('view')) p.set('view', params.get('view'));
    setParams(p);
  };

  const status = params.get('status') || 'actief';

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Zoeken in het archief</h1>
          <p className="sub">Combineer zoektermen en filters. Gearchiveerd materiaal blijft raadpleegbaar via de statusfilter.</p>
        </div>
        <span className="spacer" />
        <Link to="/materiaal/nieuw" className="btn btn-primary"><Icon name="plus" /> Materiaal toevoegen</Link>
      </div>

      <form className="searchbar" role="search" onSubmit={(e) => { e.preventDefault(); setParam('q', q.trim()); }}>
        <label className="sr-only" htmlFor="search-q">Zoekterm</label>
        <div className="input-wrap">
          <Icon name="search" />
          <input id="search-q" type="search" placeholder="Zoek in titel, omschrijving en tags…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <button className="btn btn-primary btn-lg">Zoeken</button>
      </form>

      <div className="search-layout" style={{ marginTop: '1rem' }}>
        <aside className={`filters${filtersOpen ? ' open' : ''}`} aria-label="Filters" onClick={(e) => e.target === e.currentTarget && setFiltersOpen(false)}>
          <div className="panel">
            <div className="row" style={{ marginBottom: '0.5rem' }}>
              <h2 style={{ margin: 0, fontSize: '1.05rem' }}><Icon name="filter" /> Filters</h2>
              <span className="spacer" />
              {chips.length > 0 && <button className="btn btn-ghost btn-sm" onClick={clearAll}>Wis alles</button>}
              <button className="btn btn-sm filter-toggle" onClick={() => setFiltersOpen(false)}>Toon resultaten</button>
            </div>
            <div className="filter-group">
              <div style={{ fontWeight: 650 }}>Status</div>
              <div className="filter-opts" role="radiogroup" aria-label="Status">
                {[['actief', 'Actief (concept + gepubliceerd)'], ['gepubliceerd', 'Enkel gepubliceerd'], ['gearchiveerd', 'Gearchiveerd'], ['alle', 'Alles']].map(([v, l]) => (
                  <label key={v}>
                    <input type="radio" name="status" checked={status === v} onChange={() => setParam('status', v === 'actief' ? '' : v)} />
                    <span>{l}</span>
                  </label>
                ))}
              </div>
            </div>
            {!opts ? <Spinner /> : (
              <>
                <FilterGroup title="Schooljaar" name="schoolYear" options={opts.schoolYear} params={params} setParam={setParam} defaultOpen />
                <FilterGroup title="Vak" name="subject" options={opts.subject} params={params} setParam={setParam} defaultOpen searchable />
                <FilterGroup title="Leerjaar" name="grade" options={opts.grade} params={params} setParam={setParam} defaultOpen />
                <FilterGroup title="Graad" name="graad" options={opts.graad} params={params} setParam={setParam} />
                <FilterGroup title="Richting" name="stream" options={opts.stream} params={params} setParam={setParam} searchable />
                <FilterGroup title="Type evaluatie" name="type" options={opts.type} params={params} setParam={setParam} defaultOpen />
                <FilterGroup title="Taal" name="language" options={opts.language} params={params} setParam={setParam} />
                {opts.tagCats.map(({ cat, options }) => (
                  <FilterGroup key={cat.id} title={cat.name === 'Vrije tag' ? 'Tags' : cat.name} name="tag" options={options} params={params} setParam={setParam} searchable />
                ))}
                <FilterGroup title="Auteur" name="author" options={opts.author} params={params} setParam={setParam} searchable />
                <FilterGroup title="Nog in gebruik door" name="usedBy" options={opts.usedBy} params={params} setParam={setParam} searchable />
              </>
            )}
          </div>
        </aside>

        <section aria-labelledby="results-title">
          <div className="results-bar">
            <button className="btn btn-sm filter-toggle" onClick={() => setFiltersOpen(true)}>
              <Icon name="filter" /> Filters{chips.length ? ` (${chips.length})` : ''}
            </button>
            <h2 id="results-title" style={{ margin: 0, fontSize: '1rem' }} aria-live="polite">
              {data ? `${data.total} ${data.total === 1 ? 'resultaat' : 'resultaten'}` : 'Resultaten'}
            </h2>
            <span className="spacer" />
            <label className="row small" style={{ gap: 6 }}>
              <span className="muted">Sorteer</span>
              <select value={params.get('sort') || 'recent'} onChange={(e) => setParam('sort', e.target.value === 'recent' ? '' : e.target.value)}>
                <option value="recent">Recent gewijzigd</option>
                <option value="usage">Meest gebruikt</option>
                <option value="year">Schooljaar</option>
                <option value="alpha">Alfabetisch</option>
              </select>
            </label>
            <div className="seg" role="group" aria-label="Weergave">
              <button aria-pressed={view === 'cards'} onClick={() => setParam('view', '', true)}><Icon name="grid" /> Kaarten</button>
              <button aria-pressed={view === 'table'} onClick={() => setParam('view', 'table', true)}><Icon name="list" /> Tabel</button>
            </div>
          </div>
          {chips.length > 0 && (
            <div className="quick" style={{ marginTop: 0, marginBottom: '0.9rem' }} aria-label="Actieve filters">
              {chips.map((c) => (
                <button key={c.k + c.v} className="chip active" onClick={() => removeChip(c)} aria-label={`Filter ${c.label} verwijderen`}>
                  {c.label} <span className="x" aria-hidden="true">×</span>
                </button>
              ))}
            </div>
          )}
          {loading && !data && <Spinner />}
          {error && <Notice kind="err">{error.message}</Notice>}
          {data && !data.items.length && (
            <div className="panel">
              <Empty icon="search" title="Geen materiaal gevonden">
                Probeer minder filters of een andere zoekterm.
                {status === 'actief' && <> Of <button className="btn btn-sm btn-ghost" onClick={() => setParam('status', 'alle')}>zoek ook in het archief</button>.</>}
              </Empty>
            </div>
          )}
          {data && data.items.length > 0 && (
            <div style={{ opacity: loading ? 0.6 : 1 }}>
              {view === 'table' ? (
                <MaterialTable items={data.items} />
              ) : (
                <div className="cards">{data.items.map((m) => <MaterialCard key={m.id} m={m} />)}</div>
              )}
              <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={(p) => { setParam('page', String(p), true); window.scrollTo(0, 0); }} />
            </div>
          )}
        </section>
      </div>
    </>
  );
}
