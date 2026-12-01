import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from './api.js';
import { fmtDate, STATUS_LABELS } from './format.js';

// ---------- Iconen (inline SVG, geen externe bronnen) ----------
const P = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9 16-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  download: 'M12 4v11m0 0-4-4m4 4 4-4M5 19h14',
  star: 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z',
  check: 'm5 12 5 5 9-11',
  users: 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.87M15 3.13a3.5 3.5 0 0 1 0 6.75',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  archive: 'M3 5h18v4H3zM5 9v10h14V9M10 13h4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  file: 'M7 3h7l5 5v13H7zM14 3v5h5',
  warn: 'M12 3 2 20h20L12 3zm0 6v5m0 3v.5',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 8v5m0-8.5V8',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  filter: 'M3 5h18l-7 8v6l-4-2v-4z',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 4v5l3 2',
  shield: 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3z',
  home: 'M3 11 12 4l9 7M5 10v10h14V10',
  folder: 'M3 6h6l2 2h10v11H3z',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h11',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  tag: 'M3 12V3h9l9 9-9 9-9-9zm5-4.5h.01',
  list2: 'M4 6h16M4 12h16M4 18h10',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  restore: 'M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7 9a7 7 0 0 1 14 0',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12l2-1-1-3-2 .3-1.3-1.3.3-2-3-1-1 2h-2l-1-2-3 1 .3 2L5.3 7.3 3.3 7l-1 3 2 1v2l-2 1 1 3 2-.3 1.3 1.3-.3 2 3 1 1-2h2l1 2 3-1-.3-2 1.3-1.3 2 .3 1-3-2-1z',
  log: 'M6 3h12v18H6zM9 7h6M9 11h6M9 15h4',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  menu: 'M4 6h16M4 12h16M4 18h16',
  x: 'M6 6l12 12M18 6 6 18',
};
export function Icon({ name, className = 'icon', filled = false, title }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden={title ? undefined : 'true'} role={title ? 'img' : undefined}>
      {title && <title>{title}</title>}
      <path d={P[name] || P.file} />
    </svg>
  );
}

export function Logo({ size = 30 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="7" fill="#fff" fillOpacity=".14" />
      <path d="M9 7h10l5 5v13H9z" fill="#fff" />
      <path d="M19 7v5h5" fill="#c9d6e8" />
      <path d="M12 17h9M12 20.5h9M12 24h6" stroke="#1f3a5f" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

// ---------- Badges ----------
export function StatusBadge({ status }) {
  const icon = status === 'gepubliceerd' ? 'check' : status === 'concept' ? 'edit' : 'archive';
  return (
    <span className={`badge badge-status-${status}`}>
      <Icon name={icon} /> {STATUS_LABELS[status] || status}
    </span>
  );
}

export function MetaBadges({ m, showTags = 4, showStatus = true }) {
  const tags = m.tags || [];
  return (
    <div className="badges">
      {showStatus && m.status !== 'gepubliceerd' && <StatusBadge status={m.status} />}
      {m.subject && <span className="badge badge-subject">{m.subject}</span>}
      {m.grade && <span className="badge badge-grade">{m.grade}</span>}
      {m.schoolYear && <span className="badge badge-year">{m.schoolYear}</span>}
      {m.type && <span className="badge badge-type">{m.type}</span>}
      {tags.slice(0, showTags).map((t) => (
        <span key={t} className="badge badge-tag">#{t}</span>
      ))}
      {tags.length > showTags && <span className="badge badge-tag">+{tags.length - showTags}</span>}
    </div>
  );
}

// ---------- Kleine bouwstenen ----------
export const Spinner = ({ label = 'Laden…' }) => (
  <div role="status" aria-live="polite">
    <div className="spinner" />
    <span className="sr-only">{label}</span>
  </div>
);

export function Empty({ icon = 'folder', title, children }) {
  return (
    <div className="empty">
      <Icon name={icon} />
      <p style={{ fontWeight: 600, color: 'var(--text)', margin: '0.5rem 0 0.25rem' }}>{title}</p>
      {children && <div className="small">{children}</div>}
    </div>
  );
}

export function Notice({ kind = 'info', icon, children, role }) {
  return (
    <div className={`notice notice-${kind}`} role={role}>
      <Icon name={icon || (kind === 'warn' || kind === 'err' ? 'warn' : kind === 'ok' ? 'check' : 'info')} />
      <div>{children}</div>
    </div>
  );
}

export function Initials({ name }) {
  const ini = String(name || '?')
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return <span className="avatar" aria-hidden="true">{ini}</span>;
}

// ---------- Modal ----------
export function Modal({ title, onClose, children, wide, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('input, textarea, select, button')?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title" ref={ref}>
        <h2 id="modal-title">{title}</h2>
        {children}
        {footer && <div className="actions">{footer}</div>}
      </div>
    </div>
  );
}

/** Bevestigingsdialoog; met `typeToConfirm` moet de gebruiker een tekst exact overtikken. */
export function ConfirmModal({ title, children, confirmLabel = 'Bevestigen', danger, typeToConfirm, withReason, onConfirm, onClose }) {
  const [typed, setTyped] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ok = !typeToConfirm || typed.trim() === typeToConfirm.trim();
  const go = async () => {
    setBusy(true);
    setError('');
    try {
      await onConfirm({ typed, reason });
      onClose();
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>Annuleren</button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} disabled={!ok || busy} onClick={go}>
            {busy ? 'Bezig…' : confirmLabel}
          </button>
        </>
      }
    >
      <div className="stack">
        {children}
        {withReason && (
          <label className="field">
            <span className="label">Reden (optioneel, komt in de historiek)</span>
            <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
          </label>
        )}
        {typeToConfirm && (
          <label className="field">
            <span className="label">Typ ter bevestiging exact: <code className="inline">{typeToConfirm}</code></span>
            <input type="text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </label>
        )}
        {error && <Notice kind="err">{error}</Notice>}
      </div>
    </Modal>
  );
}

// ---------- Toasts ----------
const ToastCtx = createContext(() => {});
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, kind = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, msg, kind }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), 4500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className={`toast ${t.kind === 'err' ? 'err' : ''}`}>{t.msg}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------- Data-hook ----------
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!path) return;
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    api(path, { signal: ctrl.signal })
      .then((data) => setState({ data, loading: false, error: null }))
      .catch((error) => error.name !== 'AbortError' && setState({ data: null, loading: false, error }));
    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, tick, ...deps]);
  return { ...state, reload: () => setTick((t) => t + 1), setData: (data) => setState((s) => ({ ...s, data })) };
}

// ---------- Versie & wijzigingslog ----------
function MiniMarkdown({ text }) {
  // Heel beperkte markdown (koppen + lijsten + vet) — enkel voor de eigen CHANGELOG.
  const out = [];
  let list = [];
  const flush = () => {
    if (list.length) out.push(<ul key={out.length}>{list}</ul>);
    list = [];
  };
  const inline = (s) =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
      part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part.startsWith('`') ? <code key={i} className="inline">{part.slice(1, -1)}</code> : part
    );
  text.split('\n').forEach((line, i) => {
    if (/^#\s/.test(line)) return;
    if (/^##\s/.test(line)) { flush(); out.push(<h2 key={i}>{line.slice(3)}</h2>); }
    else if (/^###\s/.test(line)) { flush(); out.push(<h3 key={i}>{line.slice(4)}</h3>); }
    else if (/^\s*[-*]\s/.test(line)) list.push(<li key={i}>{inline(line.replace(/^\s*[-*]\s/, ''))}</li>);
    else if (line.trim()) { flush(); out.push(<p key={i}>{inline(line)}</p>); }
  });
  flush();
  return <div className="markdown">{out}</div>;
}

export function VersionFooter({ admin }) {
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState(null);
  useEffect(() => {
    api('/api/version').then(setInfo).catch(() => {});
  }, []);
  return (
    <footer className="footer" style={admin ? { padding: '1rem 1.5rem 2rem', maxWidth: 'none' } : undefined}>
      <span>Proefwerkenarchief · VTI Zandhoven</span>
      <button onClick={() => setOpen(true)}>versie {info?.version || '…'} · wijzigingslog</button>
      <span>Bewaar geen leerlinggegevens in documenten of metadata.</span>
      {open && info && (
        <Modal title={`Wijzigingslog — huidige versie ${info.version}`} onClose={() => setOpen(false)} wide
          footer={<button className="btn" onClick={() => setOpen(false)}>Sluiten</button>}>
          <MiniMarkdown text={info.changelog || 'Geen wijzigingslog beschikbaar.'} />
        </Modal>
      )}
    </footer>
  );
}

export function Pager({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <nav className="pager" aria-label="Paginering">
      <button className="btn btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Vorige</button>
      <span className="muted small">Pagina {page} van {pages}</span>
      <button className="btn btn-sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>Volgende →</button>
    </nav>
  );
}

/** Link naar de detailfiche. In het beheerportaal (aparte bundle) opent die in de archief-app. */
export function MaterialLink({ id, anchor, className, children }) {
  return anchor ? (
    <a className={className} href={`/materiaal/${id}`} target="_blank" rel="noopener">{children}</a>
  ) : (
    <Link className={className} to={`/materiaal/${id}`}>{children}</Link>
  );
}

export function MaterialTable({ items, anchor = false, extraCols = [], selectable, selected, onSelect, hideAuthor }) {
  const allOn = selectable && items.length > 0 && items.every((m) => selected.has(m.id));
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {selectable && (
              <th style={{ width: 36 }}>
                <input type="checkbox" aria-label="Alles selecteren" checked={allOn}
                  onChange={() => onSelect(allOn ? new Set() : new Set(items.map((m) => m.id)))} />
              </th>
            )}
            <th>Titel</th>
            <th>Vak</th>
            <th>Klas</th>
            <th>Periode</th>
            <th>Schooljaar</th>
            {!hideAuthor && <th>Auteur</th>}
            <th className="num" title="Leerkrachten die dit nog gebruiken">In gebruik</th>
            <th>Gewijzigd</th>
            {extraCols.map((c) => <th key={c.label}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {items.map((m) => (
            <tr key={m.id}>
              {selectable && (
                <td>
                  <input type="checkbox" aria-label={`Selecteer ${m.title}`} checked={selected.has(m.id)}
                    onChange={() => {
                      const s = new Set(selected);
                      s.has(m.id) ? s.delete(m.id) : s.add(m.id);
                      onSelect(s);
                    }} />
                </td>
              )}
              <td>
                <MaterialLink className="title" id={m.id} anchor={anchor}>{m.title}</MaterialLink>
                <div className="badges" style={{ marginTop: 4 }}>
                  {m.status !== 'gepubliceerd' && <StatusBadge status={m.status} />}
                  {m.type && <span className="badge badge-type">{m.type}</span>}
                  {m.needsReview && m.status !== 'gearchiveerd' && <span className="badge badge-review">ter controle</span>}
                </div>
              </td>
              <td>{m.subject || <span className="muted">—</span>}</td>
              <td className="small">{(m.classes || []).join(', ') || <span className="muted">—</span>}</td>
              <td className="nowrap">{m.period || <span className="muted">—</span>}</td>
              <td className="nowrap">{m.schoolYear || '—'}</td>
              {!hideAuthor && <td className="nowrap">{m.author || '—'}</td>}
              <td className="num">{m.activeUsers}</td>
              <td className="nowrap">{fmtDate(m.updatedAt)}</td>
              {extraCols.map((c) => <td key={c.label}>{c.render(m)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
