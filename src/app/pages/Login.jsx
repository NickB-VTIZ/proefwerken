import React, { useEffect, useState } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../../shared/api.js';
import { Notice, Icon } from '../../shared/ui.jsx';
import { useAuth } from '../context.js';

const safeNext = (n) => (n && n.startsWith('/') && !n.startsWith('//') ? n : '/');

export default function Login() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [opts, setOpts] = useState(null);
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState(params.get('fout') || '');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/auth/options').then(setOpts).catch(() => setOpts({ smartschool: false, localLogin: false }));
  }, []);

  if (user) return <Navigate to={next} replace />;

  const smartschool = async () => {
    setBusy(true);
    setError('');
    try {
      sessionStorage.setItem('pwa_next', next);
      const { authorizeUrl } = await api('/api/sso/config');
      location.href = authorizeUrl;
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const local = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('/api/auth/login', { method: 'POST', body: form });
      location.href = next; // volledige reload: /beheer is een aparte bundle
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brandline">
          <svg width="44" height="44" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" fill="#1f3a5f" /><path d="M9 7h10l5 5v13H9z" fill="#fff" /><path d="M19 7v5h5" fill="#c9d6e8" /><path d="M12 17h9M12 20.5h9M12 24h6" stroke="#1f3a5f" strokeWidth="1.6" strokeLinecap="round" /></svg>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem' }}>Proefwerkenarchief</h1>
            <div className="muted small">VTI Zandhoven · enkel voor personeel</div>
          </div>
        </div>
        <p className="muted">Bewaar, vind en hergebruik proefwerken, taken en evaluatiemateriaal van je vakgroep.</p>
        {error && <div style={{ marginBottom: '1rem' }}><Notice kind="err" role="alert">{error}</Notice></div>}
        {opts?.smartschool && (
          <button className="btn btn-smartschool" onClick={smartschool} disabled={busy}>
            Aanmelden met Smartschool
          </button>
        )}
        {opts && !opts.smartschool && (
          <Notice kind="info">Smartschool-aanmelding is nog niet geconfigureerd op deze server.</Notice>
        )}
        {opts?.localLogin && (
          <>
            <div className="divider">of met een lokaal testaccount</div>
            <form onSubmit={local} className="stack">
              <label className="field">
                <span className="label">Gebruikersnaam</span>
                <input type="text" autoComplete="username" value={form.username} required
                  onChange={(e) => setForm({ ...form, username: e.target.value })} />
              </label>
              <label className="field">
                <span className="label">Wachtwoord</span>
                <input type="password" autoComplete="current-password" value={form.password} required
                  onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </label>
              <button className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
                <Icon name="user" /> Aanmelden
              </button>
            </form>
          </>
        )}
        <p className="small muted" style={{ marginTop: '1.25rem', marginBottom: 0 }}>
          Versie {opts?.version || '…'}
        </p>
      </div>
    </div>
  );
}
