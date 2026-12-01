import React, { useMemo, useState } from 'react';
import { api } from '../../shared/api.js';
import { useApi, Spinner, Notice, Modal, useToast, Icon } from '../../shared/ui.jsx';
import { fmtDate, ROLE_LABELS } from '../../shared/format.js';

function EditUser({ u, subjects, me, onClose, onSaved }) {
  const toast = useToast();
  const [role, setRole] = useState(u.role);
  const [isActive, setActive] = useState(u.isActive);
  const [subjectIds, setSubjectIds] = useState(u.subjectIds);
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const self = u.id === me.id;
  const save = async () => {
    setErr('');
    try {
      await api(`/api/admin/users/${u.id}`, { method: 'PUT', body: { role, isActive, subjectIds, ...(password ? { password } : {}) } });
      toast('Gebruiker bijgewerkt.');
      onSaved();
      onClose();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <Modal title={`${u.firstName} ${u.lastName}`} onClose={onClose} wide
      footer={<><button className="btn" onClick={onClose}>Annuleren</button><button className="btn btn-primary" onClick={save}>Opslaan</button></>}>
      <div className="stack">
        {u.isSuperAdmin && <Notice kind="info">Superadmin via SUPERADMIN_SSO_IDS: is altijd beheerder, ongeacht de rol hieronder.</Notice>}
        <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ fontWeight: 600 }}>Rol</legend>
          {Object.entries(ROLE_LABELS).map(([k, l]) => (
            <label key={k} className="checkbox" style={{ marginTop: 6 }}>
              <input type="radio" name="role" checked={role === k} disabled={self && k !== 'beheerder'} onChange={() => setRole(k)} />
              <span><strong>{l}</strong> <span className="muted small">
                {k === 'leerkracht' && '— zoeken, bekijken, downloaden, eigen materiaal toevoegen en aanpassen'}
                {k === 'vakgroepbeheerder' && '— daarnaast: materiaal binnen toegewezen vakken controleren, aanpassen, archiveren, verwijderen'}
                {k === 'beheerder' && '— volledige toegang, inclusief dit beheersysteem'}
              </span></span>
            </label>
          ))}
        </fieldset>
        {role === 'vakgroepbeheerder' && (
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ fontWeight: 600 }}>Toegewezen vakken</legend>
            <div className="quick">
              {subjects.map((s) => {
                const on = subjectIds.includes(s.id);
                return <button type="button" key={s.id} className={`chip${on ? ' active' : ''}`} aria-pressed={on}
                  onClick={() => setSubjectIds(on ? subjectIds.filter((x) => x !== s.id) : [...subjectIds, s.id])}>{s.name}</button>;
              })}
            </div>
          </fieldset>
        )}
        <label className="checkbox">
          <input type="checkbox" checked={isActive} disabled={self} onChange={(e) => setActive(e.target.checked)} />
          <span>Account actief (gedeactiveerde gebruikers kunnen niet aanmelden; hun materiaal blijft bewaard)</span>
        </label>
        {u.authMethod === 'lokaal' && (
          <label className="field">
            <span className="label">Nieuw wachtwoord (lokaal account)</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="Leeg laten = ongewijzigd" />
          </label>
        )}
        {err && <Notice kind="err">{err}</Notice>}
      </div>
    </Modal>
  );
}

function NewUser({ onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ authMethod: 'smartschool', firstName: '', lastName: '', ssoUsername: '', email: '', username: '', password: '', role: 'leerkracht' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    try {
      await api('/api/admin/users', { method: 'POST', body: f });
      toast('Gebruiker aangemaakt.');
      onSaved();
      onClose();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <Modal title="Gebruiker toevoegen" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Annuleren</button><button className="btn btn-primary" onClick={save}>Aanmaken</button></>}>
      <div className="stack">
        <Notice kind="info">Normaal worden accounts automatisch aangemaakt bij de eerste Smartschool-aanmelding. Vooraf aanmaken is handig om al een rol toe te kennen.</Notice>
        <label className="field"><span className="label">Type account</span>
          <select value={f.authMethod} onChange={set('authMethod')}>
            <option value="smartschool">Smartschool (koppeling via gebruikersnaam)</option>
            <option value="lokaal">Lokaal (test-/noodaccount)</option>
          </select>
        </label>
        <div className="grid-2">
          <label className="field"><span className="label">Voornaam<span className="req">*</span></span><input type="text" value={f.firstName} onChange={set('firstName')} /></label>
          <label className="field"><span className="label">Achternaam<span className="req">*</span></span><input type="text" value={f.lastName} onChange={set('lastName')} /></label>
        </div>
        {f.authMethod === 'smartschool' ? (
          <label className="field"><span className="label">Smartschool-gebruikersnaam<span className="req">*</span></span><input type="text" value={f.ssoUsername} onChange={set('ssoUsername')} /></label>
        ) : (
          <div className="grid-2">
            <label className="field"><span className="label">Gebruikersnaam<span className="req">*</span></span><input type="text" value={f.username} onChange={set('username')} /></label>
            <label className="field"><span className="label">Wachtwoord<span className="req">*</span></span><input type="password" value={f.password} onChange={set('password')} autoComplete="new-password" /></label>
          </div>
        )}
        <label className="field"><span className="label">Rol</span>
          <select value={f.role} onChange={set('role')}>{Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </label>
        {err && <Notice kind="err">{err}</Notice>}
      </div>
    </Modal>
  );
}

export default function Users({ me }) {
  const { data, loading, error, reload } = useApi('/api/admin/users');
  const lookups = useApi('/api/lookups').data;
  const [edit, setEdit] = useState(null);
  const [adding, setAdding] = useState(false);
  const [needle, setNeedle] = useState('');
  const [roleF, setRoleF] = useState('');
  const subjName = useMemo(() => Object.fromEntries((lookups?.subjects || []).map((s) => [s.id, s.name])), [lookups]);
  const items = (data?.items || []).filter((u) =>
    (!roleF || u.role === roleF) && (!needle || `${u.firstName} ${u.lastName} ${u.login || ''}`.toLowerCase().includes(needle.toLowerCase())));
  return (
    <>
      <div className="page-head">
        <div><h1>Gebruikers &amp; rollen</h1><p className="sub">Wijs rollen toe en koppel vakgroepbeheerders aan hun vakken.</p></div>
        <span className="spacer" />
        <button className="btn btn-primary" onClick={() => setAdding(true)}><Icon name="plus" /> Gebruiker toevoegen</button>
      </div>
      <div className="panel row" style={{ marginBottom: '1rem' }}>
        <input type="search" placeholder="Zoek op naam of login" value={needle} onChange={(e) => setNeedle(e.target.value)} style={{ flex: 2, minWidth: 200 }} aria-label="Zoek gebruiker" />
        <select value={roleF} onChange={(e) => setRoleF(e.target.value)} style={{ flex: 1, minWidth: 160 }} aria-label="Filter op rol">
          <option value="">Alle rollen</option>
          {Object.entries(ROLE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {loading && <Spinner />}
      {error && <Notice kind="err">{error.message}</Notice>}
      {data && (
        <div className="table-wrap">
          <table className="data">
            <thead><tr><th>Naam</th><th>Login</th><th>Rol</th><th>Vakken</th><th className="num">Ingediend</th><th className="num">In gebruik</th><th>Laatst aangemeld</th><th></th></tr></thead>
            <tbody>
              {items.map((u) => (
                <tr key={u.id} style={!u.isActive ? { opacity: 0.55 } : undefined}>
                  <td><strong>{u.firstName} {u.lastName}</strong>{u.isDemo && <span className="badge badge-type" style={{ marginLeft: 6 }}>demo</span>}{!u.isActive && <span className="badge badge-status-gearchiveerd" style={{ marginLeft: 6 }}>inactief</span>}</td>
                  <td className="small">{u.login || '—'}<div className="muted">{u.authMethod}</div></td>
                  <td>{ROLE_LABELS[u.role]}{u.isSuperAdmin && <div className="small muted">superadmin</div>}</td>
                  <td className="small">{u.role === 'vakgroepbeheerder' ? (u.subjectIds.map((id) => subjName[id]).join(', ') || <span style={{ color: 'var(--danger)' }}>geen vakken!</span>) : '—'}</td>
                  <td className="num">{u.authored}</td>
                  <td className="num">{u.inUse}</td>
                  <td className="nowrap small">{fmtDate(u.lastLogin)}</td>
                  <td><button className="btn btn-sm" onClick={() => setEdit(u)}><Icon name="edit" /> Bewerken</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {edit && <EditUser u={edit} me={me} subjects={lookups?.subjects || []} onClose={() => setEdit(null)} onSaved={reload} />}
      {adding && <NewUser onClose={() => setAdding(false)} onSaved={reload} />}
    </>
  );
}
