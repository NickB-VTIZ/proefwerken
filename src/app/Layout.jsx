import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from './context.js';
import { Logo, Icon, VersionFooter, Notice } from '../shared/ui.jsx';
import { ROLE_LABELS } from '../shared/format.js';

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const [params] = useSearchParams();
  useEffect(() => setOpen(false), [loc.pathname]);
  const melding = params.get('melding');
  return (
    <>
      <a href="#main" className="skip-link">Naar de inhoud</a>
      <header className={`topbar${open ? ' open' : ''}`}>
        <div className="topbar-inner">
          <NavLink to="/" className="brand" aria-label="Proefwerkenarchief — startpagina">
            <Logo />
            <span>Proefwerkenarchief<small>VTI Zandhoven</small></span>
          </NavLink>
          <button className="menu-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
            <Icon name={open ? 'x' : 'menu'} /> <span className="sr-only">Menu</span>
          </button>
          <nav className="nav" aria-label="Hoofdmenu">
            <NavLink to="/" end>Start</NavLink>
            <NavLink to="/zoeken">Zoeken</NavLink>
            <NavLink to="/mijn">Mijn proefwerken</NavLink>
            {['vakgroepbeheerder', 'beheerder'].includes(user.role) && <NavLink to="/vakgroep">Vakgroep</NavLink>}
            {user.role === 'beheerder' && (
              <a href="/beheer" className="nav-beheer"><Icon name="settings" /> Beheer</a>
            )}
          </nav>
          <div className="usermenu">
            <div className="who">
              {user.name}
              <small>{ROLE_LABELS[user.role]}{user.authMethod === 'lokaal' ? ' · lokaal account' : ''}</small>
            </div>
            <button className="btn btn-sm" onClick={logout} style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,.4)' }}>
              <Icon name="logout" /> Afmelden
            </button>
          </div>
        </div>
      </header>
      <main id="main" className="page">
        {melding === 'geen-beheerrechten' && (
          <div style={{ marginBottom: '1rem' }}>
            <Notice kind="warn" role="alert">Het beheersysteem is enkel toegankelijk voor beheerders.</Notice>
          </div>
        )}
        <Outlet />
      </main>
      <VersionFooter />
    </>
  );
}
