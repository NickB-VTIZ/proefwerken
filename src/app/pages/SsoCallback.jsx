import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../../shared/api.js';
import { Spinner, Notice } from '../../shared/ui.jsx';

// Smartschool stuurt de gebruiker terug naar SS_REDIRECT (= https://<host>/sso/callback)
// met ?code=…&state=…. De code wordt server-side ingewisseld (zoals in het ICT-paspoort).
export default function SsoCallback() {
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const code = params.get('code');
    if (!code) {
      setError(params.get('error_description') || params.get('error') || 'Geen aanmeldcode ontvangen van Smartschool.');
      return;
    }
    api('/api/sso/token', { method: 'POST', body: { code, state: params.get('state') } })
      .then(() => {
        const next = sessionStorage.getItem('pwa_next') || '/';
        sessionStorage.removeItem('pwa_next');
        location.replace(next.startsWith('/') && !next.startsWith('//') ? next : '/');
      })
      .catch((e) => setError(e.message));
  }, [params]);
  return (
    <div className="login-wrap">
      <div className="login-card">
        {error ? (
          <>
            <Notice kind="err" role="alert">{error}</Notice>
            <p style={{ marginTop: '1rem' }}><Link to="/login">Terug naar aanmelden</Link></p>
          </>
        ) : (
          <Spinner label="Aanmelden via Smartschool…" />
        )}
      </div>
    </div>
  );
}
