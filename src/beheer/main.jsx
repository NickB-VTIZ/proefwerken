import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Route, Routes, useLocation, Navigate } from 'react-router-dom';
import '../shared/styles.css';
import { api } from '../shared/api.js';
import { ToastProvider, Spinner, Icon, Logo, VersionFooter } from '../shared/ui.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Materials from './pages/Materials.jsx';
import Quality from './pages/Quality.jsx';
import Duplicates from './pages/Duplicates.jsx';
import Unused from './pages/Unused.jsx';
import Trash from './pages/Trash.jsx';
import Users from './pages/Users.jsx';
import Lists from './pages/Lists.jsx';
import Tags from './pages/Tags.jsx';
import Rules from './pages/Rules.jsx';
import Audit from './pages/Audit.jsx';
import Reports from './pages/Reports.jsx';

function Shell({ user, counts }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);
  const L = ({ to, icon, children, pill, end }) => (
    <NavLink to={to} end={end}>
      <Icon name={icon} /> {children}
      {pill ? <span className="pill">{pill}</span> : null}
    </NavLink>
  );
  return (
    <div className={`admin-shell${open ? ' menu-open' : ''}`}>
      <aside className="admin-side" aria-label="Beheermenu">
        <a className="brand" href="/"><Logo /> <span>Proefwerkenarchief<small>Beheersysteem</small></span></a>
        <div className="admin-mode-flag"><Icon name="shield" /> Beheermodus</div>
        <nav>
          <L to="/" icon="chart" end>Dashboard</L>
          <div className="grp">Materiaal</div>
          <L to="/materiaal" icon="folder">Alle materiaal</L>
          <L to="/controle" icon="check" pill={counts?.needsReview + counts?.missingMetadata || null}>Controle &amp; metadata</L>
          <L to="/dubbels" icon="copy">Dubbele uploads</L>
          <L to="/ongebruikt" icon="clock" pill={counts?.unused || null}>Ongebruikt &amp; verouderd</L>
          <L to="/archief" icon="archive">Archief</L>
          <L to="/prullenbak" icon="trash" pill={counts?.trash || null}>Prullenbak</L>
          <div className="grp">Organisatie</div>
          <L to="/gebruikers" icon="users">Gebruikers &amp; rollen</L>
          <L to="/lijsten/classes" icon="list2">Klassen</L>
          <L to="/lijsten/subjects" icon="list2">Vakken</L>
          <L to="/lijsten/periods" icon="list2">Periodes</L>
          <L to="/lijsten/streams" icon="list2">Richtingen</L>
          <L to="/lijsten/grades" icon="list2">Leerjaren</L>
          <L to="/lijsten/school-years" icon="list2">Schooljaren</L>
          <L to="/lijsten/types" icon="list2">Types materiaal</L>
          <L to="/lijsten/tag-categories" icon="tag">Tagcategorieën</L>
          <L to="/tags" icon="tag">Tags</L>
          <div className="grp">Opvolging</div>
          <L to="/archiefregels" icon="settings">Archiefregels</L>
          <L to="/auditlog" icon="log">Auditlog</L>
          <L to="/rapporten" icon="download">Rapporten (CSV)</L>
        </nav>
      </aside>
      <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <header className="admin-top">
          <button className="btn btn-sm admin-menu-btn" onClick={() => setOpen(!open)} aria-expanded={open}><Icon name="menu" /> Menu</button>
          <strong>Beheersysteem</strong>
          <span className="spacer" />
          <span className="small muted">{user.name}{user.isSuperAdmin ? ' · superadmin' : ''}</span>
          <a className="btn btn-sm" href="/"><Icon name="home" /> Terug naar archief</a>
        </header>
        <main className="admin-main" id="main">
          <Routes>
            <Route index element={<Dashboard />} />
            <Route path="materiaal" element={<Materials />} />
            <Route path="controle" element={<Quality />} />
            <Route path="dubbels" element={<Duplicates />} />
            <Route path="ongebruikt" element={<Unused />} />
            <Route path="archief" element={<Materials archived />} />
            <Route path="prullenbak" element={<Trash />} />
            <Route path="gebruikers" element={<Users me={user} />} />
            <Route path="lijsten/:kind" element={<Lists />} />
            <Route path="tags" element={<Tags />} />
            <Route path="archiefregels" element={<Rules />} />
            <Route path="auditlog" element={<Audit />} />
            <Route path="rapporten" element={<Reports />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <VersionFooter admin />
      </div>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(null);
  const [counts, setCounts] = useState(null);
  useEffect(() => {
    api('/api/me')
      .then((d) => {
        if (d.user.role !== 'beheerder') location.href = '/?melding=geen-beheerrechten';
        else setUser(d.user);
      })
      .catch(() => (location.href = '/login?next=/beheer'));
    api('/api/admin/dashboard').then((d) => setCounts(d.totals)).catch(() => {});
  }, []);
  if (!user) return <Spinner />;
  return (
    <BrowserRouter basename="/beheer">
      <ToastProvider>
        <Shell user={user} counts={counts} />
      </ToastProvider>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')).render(<App />);
