import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import '../shared/styles.css';
import { api } from '../shared/api.js';
import { ToastProvider, Spinner } from '../shared/ui.jsx';
import Layout from './Layout.jsx';
import Login from './pages/Login.jsx';
import SsoCallback from './pages/SsoCallback.jsx';
import Home from './pages/Home.jsx';
import Search from './pages/Search.jsx';
import Detail from './pages/Detail.jsx';
import MaterialForm from './pages/MaterialForm.jsx';
import Mine from './pages/Mine.jsx';
import Vakgroep from './pages/Vakgroep.jsx';

import { AuthCtx, LookupCtx, useAuth } from './context.js';

function AuthGate({ children }) {
  const [state, setState] = useState({ loading: true, user: null });
  const [lookups, setLookups] = useState(null);
  const loc = useLocation();
  const load = () =>
    api('/api/me')
      .then((d) => setState({ loading: false, user: d.user }))
      .catch(() => setState({ loading: false, user: null }));
  useEffect(() => {
    load();
  }, []);
  useEffect(() => {
    if (state.user) api('/api/lookups').then(setLookups).catch(() => {});
  }, [state.user]);
  const publicPath = loc.pathname === '/login' || loc.pathname === '/sso/callback';
  if (state.loading) return <Spinner />;
  if (!state.user && !publicPath) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  const ctx = {
    user: state.user,
    refresh: load,
    reloadLookups: () => api('/api/lookups').then(setLookups),
    logout: async () => {
      await api('/api/auth/logout', { method: 'POST' });
      location.href = '/login';
    },
  };
  return (
    <AuthCtx.Provider value={ctx}>
      <LookupCtx.Provider value={lookups}>{children}</LookupCtx.Provider>
    </AuthCtx.Provider>
  );
}

function RoleRoute({ roles, children }) {
  const { user } = useAuth();
  return roles.includes(user.role) ? children : <Navigate to="/" replace />;
}

function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthGate>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/sso/callback" element={<SsoCallback />} />
            <Route element={<Layout />}>
              <Route index element={<Home />} />
              <Route path="zoeken" element={<Search />} />
              <Route path="materiaal/nieuw" element={<MaterialForm />} />
              <Route path="materiaal/:id" element={<Detail />} />
              <Route path="materiaal/:id/bewerken" element={<MaterialForm />} />
              <Route path="mijn" element={<Mine />} />
              <Route path="vakgroep" element={<RoleRoute roles={['vakgroepbeheerder', 'beheerder']}><Vakgroep /></RoleRoute>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </AuthGate>
      </ToastProvider>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')).render(<App />);
