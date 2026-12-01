import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../../shared/api.js';
import { useApi, Spinner, Icon, Notice, StatusBadge, Initials, ConfirmModal, useToast } from '../../shared/ui.jsx';
import { fmtDate, fmtDateTime, fmtBytes, fileKind, LANG_LABELS, fmtRelative } from '../../shared/format.js';
import { useAuth } from '../context.js';

function FileRow({ f, old }) {
  const isPdf = f.mime === 'application/pdf';
  return (
    <li className="file-item">
      <span className="file-kind">{fileKind(f.name)}</span>
      <div style={{ flex: 1, minWidth: 180 }}>
        <div className="fname">{f.name}</div>
        <div className="small muted">
          {fmtBytes(f.size)} · toegevoegd in versie {f.addedInVersion}
          {old && ` · verwijderd in versie ${f.removedInVersion}`}
        </div>
      </div>
      <div className="actions">
        {isPdf && (
          <a className="btn btn-sm" href={`/api/files/${f.id}?inline=1`} target="_blank" rel="noopener">
            <Icon name="eye" /> Bekijken
          </a>
        )}
        <a className="btn btn-sm btn-primary" href={`/api/files/${f.id}`} download>
          <Icon name="download" /> Downloaden
        </a>
      </div>
    </li>
  );
}

export default function Detail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const { data: m, loading, error, setData, reload } = useApi(`/api/materials/${id}`);
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null);
  const [comment, setComment] = useState('');

  if (loading && !m) return <Spinner />;
  if (error) return <Notice kind="err">{error.status === 404 ? 'Dit materiaal bestaat niet of je hebt er geen toegang toe.' : error.message}</Notice>;
  if (!m) return null;

  const p = m.permissions;
  const act = async (fn, okMsg) => {
    setBusy(true);
    try {
      await fn();
      if (okMsg) toast(okMsg);
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const toggleInUse = () =>
    act(async () => {
      const r = await api(`/api/materials/${m.id}/in-use`, { method: m.inUseByMe ? 'DELETE' : 'POST' });
      reload();
      toast(r.inUseByMe ? 'Genoteerd: jij gebruikt dit materiaal nog.' : 'Je staat niet langer als gebruiker vermeld.');
    });
  const toggleFav = () =>
    act(async () => {
      const r = await api(`/api/materials/${m.id}/favorite`, { method: m.isFavorite ? 'DELETE' : 'POST' });
      setData({ ...m, isFavorite: r.isFavorite });
    });
  const review = () => act(async () => setData(await api(`/api/materials/${m.id}/review`, { method: 'POST' })), 'Gemarkeerd als gecontroleerd.');
  const addComment = (e) => {
    e.preventDefault();
    act(async () => {
      await api(`/api/materials/${m.id}/comments`, { method: 'POST', body: { body: comment } });
      setComment('');
      reload();
    }, 'Opmerking toegevoegd.');
  };

  const streams = m.streamList.map((s) => s.name).join(', ');
  const tagsByCat = m.tagList.reduce((acc, t) => ((acc[t.category] = acc[t.category] || []).push(t), acc), {});

  return (
    <>
      <nav className="small muted" aria-label="Kruimelpad" style={{ marginBottom: '0.5rem' }}>
        <Link to="/zoeken">Zoeken</Link>
        {m.subject && <> / <Link to={`/zoeken?subject=${m.subjectId}`}>{m.subject}</Link></>}
      </nav>
      <div className="page-head" style={{ alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <h1 className="detail-title">{m.title}</h1>
          <div className="badges">
            <StatusBadge status={m.status} />
            {m.needsReview && m.status !== 'gearchiveerd' && <span className="badge badge-review">ter controle bij vakgroep</span>}
            {m.subject && <span className="badge badge-subject">{m.subject}</span>}
            {m.grade && <span className="badge badge-grade">{m.grade}</span>}
            {m.schoolYear && <span className="badge badge-year">{m.schoolYear}</span>}
            {m.type && <span className="badge badge-type">{m.type}</span>}
          </div>
        </div>
      </div>

      {m.deletedAt && <div style={{ marginBottom: '1rem' }}><Notice kind="err">Dit materiaal staat in de prullenbak (sinds {fmtDate(m.deletedAt)}). Herstellen kan via het beheersysteem.</Notice></div>}
      {m.status === 'gearchiveerd' && (
        <div style={{ marginBottom: '1rem' }}>
          <Notice kind="info">Dit materiaal is gearchiveerd{m.archivedAt ? ` op ${fmtDate(m.archivedAt)}` : ''}. Je kan het nog raadplegen en downloaden.</Notice>
        </div>
      )}

      <div className="actions" style={{ marginBottom: '1.25rem' }}>
        {m.status !== 'gearchiveerd' && !m.deletedAt && (
          <button className={`btn ${m.inUseByMe ? '' : 'btn-primary'}`} onClick={toggleInUse} disabled={busy}>
            <Icon name={m.inUseByMe ? 'x' : 'users'} /> {m.inUseByMe ? 'Ik gebruik dit niet meer' : 'Ik gebruik dit nog'}
          </button>
        )}
        <button className={`btn ${m.isFavorite ? 'fav-on' : ''}`} onClick={toggleFav} disabled={busy} aria-pressed={m.isFavorite}>
          <Icon name="star" filled={m.isFavorite} /> {m.isFavorite ? 'Favoriet' : 'Bewaar als favoriet'}
        </button>
        {p.edit && <Link className="btn" to={`/materiaal/${m.id}/bewerken`}><Icon name="edit" /> Bewerken</Link>}
        {p.review && m.needsReview && <button className="btn" onClick={review} disabled={busy}><Icon name="check" /> Markeer als gecontroleerd</button>}
        {p.archive && <button className="btn" onClick={() => setModal('archive')}><Icon name="archive" /> Archiveren</button>}
        {p.unarchive && <button className="btn" onClick={() => setModal('unarchive')}><Icon name="restore" /> Herstellen uit archief</button>}
        {p.delete && <button className="btn" style={{ color: 'var(--danger)' }} onClick={() => setModal('delete')}><Icon name="trash" /> Verwijderen</button>}
      </div>

      <div className="detail-layout">
        <div>
          <section className="panel" aria-labelledby="h-files">
            <div className="panel-head">
              <h2 id="h-files">Bestanden</h2>
              <span className="muted small">versie {m.currentVersion}</span>
            </div>
            {m.files.length ? (
              <ul className="file-list">{m.files.map((f) => <FileRow key={f.id} f={f} />)}</ul>
            ) : (
              <p className="muted">Geen bestanden.</p>
            )}
            {m.previousFiles.length > 0 && (
              <details style={{ marginTop: '0.9rem' }}>
                <summary className="small" style={{ cursor: 'pointer' }}>Bestanden uit vorige versies ({m.previousFiles.length})</summary>
                <ul className="file-list" style={{ marginTop: '0.6rem' }}>{m.previousFiles.map((f) => <FileRow key={f.id} f={f} old />)}</ul>
              </details>
            )}
          </section>

          <section className="panel" aria-labelledby="h-desc">
            <h2 id="h-desc">Omschrijving</h2>
            {m.description ? <p style={{ whiteSpace: 'pre-line' }}>{m.description}</p> : <p className="muted">Geen omschrijving.</p>}
            {m.usageTips && (
              <>
                <h3 style={{ marginTop: '1rem' }}>Gebruikstips voor collega's</h3>
                <Notice kind="info" icon="info"><span style={{ whiteSpace: 'pre-line' }}>{m.usageTips}</span></Notice>
              </>
            )}
          </section>

          <section className="panel" aria-labelledby="h-comments">
            <h2 id="h-comments">Opmerkingen en ervaringen ({m.comments.length})</h2>
            {m.comments.map((c) => (
              <div key={c.id} className="comment">
                <div className="row small" style={{ gap: 8 }}>
                  <Initials name={c.author} /> <strong>{c.author || 'Onbekend'}</strong>
                  <span className="muted">{fmtDateTime(c.createdAt)}</span>
                  <span className="spacer" />
                  {c.canDelete && (
                    <button className="btn btn-ghost btn-sm" onClick={() => act(async () => { await api(`/api/comments/${c.id}`, { method: 'DELETE' }); reload(); })}>
                      Verwijderen
                    </button>
                  )}
                </div>
                <p style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-line' }}>{c.body}</p>
              </div>
            ))}
            <form onSubmit={addComment} style={{ marginTop: '0.75rem' }} className="stack">
              <label className="field">
                <span className="label">Deel een tip of ervaring</span>
                <textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={2000}
                  placeholder="Bv. 'Reken 60 minuten', 'vraag 3 aangepast voor 4 EM'… Geen namen van leerlingen." />
              </label>
              <div><button className="btn" disabled={busy || comment.trim().length < 2}>Opmerking plaatsen</button></div>
            </form>
          </section>

          <section className="panel" aria-labelledby="h-versions">
            <h2 id="h-versions">Versiegeschiedenis</h2>
            <ol className="timeline">
              {m.versions.map((v) => (
                <li key={v.version}>
                  <strong>Versie {v.version}</strong> — {v.note || 'Gewijzigd'}
                  <div className="small muted">{v.changedBy || 'onbekend'} · {fmtDateTime(v.createdAt)}</div>
                  {v.snapshot?.files?.length > 0 && (
                    <div className="small muted">Bestanden: {v.snapshot.files.map((f) => f.name).join(', ')}</div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </div>

        <aside className="stack">
          <section className={`inuse-box${m.activeUsers ? '' : ' off'}`} aria-labelledby="h-inuse">
            <h2 id="h-inuse" style={{ fontSize: '1.05rem' }}>
              <Icon name="users" /> Nog in gebruik door {m.activeUsers} {m.activeUsers === 1 ? 'leerkracht' : 'leerkrachten'}
            </h2>
            {m.activeUserList.length ? (
              <ul className="users-list">
                {m.activeUserList.map((u) => (
                  <li key={u.id}>
                    <Initials name={u.name} />
                    <span>{u.name}{u.id === user.id && ' (jij)'}<br /><span className="small muted">sinds {fmtDate(u.since)}</span></span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="small muted" style={{ margin: 0 }}>Niemand heeft aangegeven dit nog te gebruiken.</p>
            )}
            <p className="small muted" style={{ margin: '0.75rem 0 0' }}>
              Dit is geen beoordeling: het toont collega's welk materiaal actueel is.
            </p>
          </section>

          <section className="panel" aria-labelledby="h-fiche">
            <h2 id="h-fiche" style={{ fontSize: '1.05rem' }}>Fiche</h2>
            <dl className="meta-list">
              <dt>Auteur</dt><dd>{m.author || '—'}</dd>
              <dt>Vak</dt><dd>{m.subject || '—'}</dd>
              <dt>Leerjaar</dt><dd>{m.grade || '—'}{m.graad ? ` (${m.graad}${m.graad === 1 ? 'ste' : 'de'} graad)` : ''}</dd>
              <dt>Richting(en)</dt><dd>{streams || 'alle / niet van toepassing'}</dd>
              <dt>Schooljaar</dt><dd>{m.schoolYear || '—'}</dd>
              <dt>Type</dt><dd>{m.type || '—'}</dd>
              <dt>Taal</dt><dd>{LANG_LABELS[m.language] || m.language || '—'}</dd>
              <dt>Aangemaakt</dt><dd>{fmtDate(m.createdAt)}</dd>
              <dt>Gewijzigd</dt><dd>{fmtDate(m.updatedAt)} <span className="muted small">({fmtRelative(m.updatedAt)})</span></dd>
              <dt>Versie</dt><dd>{m.currentVersion}</dd>
              <dt>Downloads</dt><dd>{m.downloads}</dd>
              <dt>Gecontroleerd</dt><dd>{m.reviewedAt ? `${m.reviewedBy || ''}, ${fmtDate(m.reviewedAt)}` : 'nog niet'}</dd>
            </dl>
          </section>

          <section className="panel" aria-labelledby="h-tags">
            <h2 id="h-tags" style={{ fontSize: '1.05rem' }}>Tags</h2>
            {Object.keys(tagsByCat).length ? (
              Object.entries(tagsByCat).map(([cat, tags]) => (
                <div key={cat} style={{ marginBottom: '0.6rem' }}>
                  <div className="small muted">{cat}</div>
                  <div className="badges">
                    {tags.map((t) => <Link key={t.id} className="badge badge-tag" to={`/zoeken?tag=${t.id}&status=alle`}>#{t.name}</Link>)}
                  </div>
                </div>
              ))
            ) : (
              <p className="muted small">Nog geen tags.</p>
            )}
          </section>
        </aside>
      </div>

      {modal === 'archive' && (
        <ConfirmModal title="Materiaal archiveren?" confirmLabel="Archiveren" withReason onClose={() => setModal(null)}
          onConfirm={async ({ reason }) => { setData(await api(`/api/materials/${m.id}/archive`, { method: 'POST', body: { reason } })); toast('Gearchiveerd.'); }}>
          <p>"{m.title}" verdwijnt uit de standaardzoekresultaten maar blijft raadpleegbaar en kan altijd hersteld worden.</p>
        </ConfirmModal>
      )}
      {modal === 'unarchive' && (
        <ConfirmModal title="Herstellen uit archief?" confirmLabel="Herstellen" withReason onClose={() => setModal(null)}
          onConfirm={async ({ reason }) => { setData(await api(`/api/materials/${m.id}/unarchive`, { method: 'POST', body: { reason } })); toast('Hersteld.'); }}>
          <p>Het materiaal wordt opnieuw gepubliceerd.</p>
        </ConfirmModal>
      )}
      {modal === 'delete' && (
        <ConfirmModal title="Materiaal verwijderen?" confirmLabel="Naar prullenbak" danger withReason typeToConfirm="VERWIJDEREN" onClose={() => setModal(null)}
          onConfirm={async ({ reason }) => { await api(`/api/materials/${m.id}`, { method: 'DELETE', body: { confirm: true, reason } }); toast('Verplaatst naar de prullenbak.'); nav('/zoeken'); }}>
          <Notice kind="warn">Het materiaal gaat naar de prullenbak. Een beheerder kan het herstellen; definitief wissen kan enkel in het beheersysteem. Overweeg eerst <strong>archiveren</strong>.</Notice>
        </ConfirmModal>
      )}
    </>
  );
}
