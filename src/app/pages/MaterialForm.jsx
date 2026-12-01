import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, upload } from '../../shared/api.js';
import { Spinner, Icon, Notice, useToast, ConfirmModal } from '../../shared/ui.jsx';
import { fmtBytes, fileKind, STATUS_LABELS } from '../../shared/format.js';
import { useLookups } from '../context.js';

function Field({ label, required, error, hint, children }) {
  return (
    <label className={`field${error ? ' invalid' : ''}`}>
      <span className="label">{label}{required && <span className="req" aria-hidden="true">*</span>}{required && <span className="sr-only"> (verplicht)</span>}</span>
      {children}
      {hint && !error && <div className="hint">{hint}</div>}
      {error && <div className="err" role="alert">{error}</div>}
    </label>
  );
}

const PrivacyWarning = () => (
  <Notice kind="warn" icon="shield">
    <strong>Privacy: anonimiseer eerst.</strong> Upload geen documenten met namen van leerlingen, puntenlijsten,
    ingevulde kopijen, foto's van leerlingen of andere persoonsgegevens. Verwijder die gegevens vóór je uploadt.
    Zet ook in titel, omschrijving en tags geen persoonsgegevens.
  </Notice>
);

function Dropzone({ files, setFiles, limits }) {
  const input = useRef(null);
  const [drag, setDrag] = useState(false);
  const [errors, setErrors] = useState([]);
  const add = (list) => {
    const errs = [];
    const ok = [];
    for (const f of list) {
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      if (!limits.extensions.includes(ext)) errs.push(`${f.name}: bestandstype .${ext} is niet toegelaten.`);
      else if (f.size > limits.maxMb * 1024 * 1024) errs.push(`${f.name}: groter dan ${limits.maxMb} MB.`);
      else if (f.size === 0) errs.push(`${f.name}: leeg bestand.`);
      else if (!files.some((x) => x.name === f.name && x.size === f.size)) ok.push(f);
    }
    const next = [...files, ...ok];
    if (next.length > limits.maxFiles) errs.push(`Maximaal ${limits.maxFiles} bestanden per keer.`);
    setErrors(errs);
    setFiles(next.slice(0, limits.maxFiles));
  };
  return (
    <div className="stack">
      <div
        className={`dropzone${drag ? ' drag' : ''}`}
        role="button"
        tabIndex={0}
        aria-label="Bestanden kiezen of hierheen slepen"
        onClick={() => input.current.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), input.current.click())}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); add([...e.dataTransfer.files]); }}
      >
        <Icon name="download" className="icon" />
        <strong>Sleep bestanden hierheen of klik om te kiezen</strong>
        <span className="small muted">
          PDF, Word, PowerPoint, Excel, OpenDocument, ZIP, afbeeldingen · max. {limits.maxMb} MB per bestand · max. {limits.maxFiles} bestanden
        </span>
        <input ref={input} type="file" multiple hidden accept={limits.extensions.map((e) => `.${e}`).join(',')}
          onChange={(e) => { add([...e.target.files]); e.target.value = ''; }} />
      </div>
      {errors.map((e) => <div key={e} className="err">{e}</div>)}
      {files.length > 0 && (
        <ul className="file-list">
          {files.map((f, i) => (
            <li key={f.name + f.size} className="file-item">
              <span className="file-kind">{fileKind(f.name)}</span>
              <div style={{ flex: 1 }}><div className="fname">{f.name}</div><div className="small muted">{fmtBytes(f.size)}</div></div>
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setFiles(files.filter((_, j) => j !== i))}>
                <Icon name="x" /> Verwijderen
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function TagPicker({ lookups, tagIds, setTagIds, newTags, setNewTags }) {
  const [text, setText] = useState('');
  const all = lookups.tagCategories.flatMap((c) => c.tags);
  const suggestions = text.length >= 2
    ? all.filter((t) => t.name.includes(text.toLowerCase()) && !tagIds.includes(t.id)).slice(0, 8)
    : [];
  const toggle = (id) => setTagIds(tagIds.includes(id) ? tagIds.filter((x) => x !== id) : [...tagIds, id]);
  const addFree = () => {
    const t = text.trim().toLowerCase().replace(/^#/, '');
    if (!t) return;
    const existing = all.find((x) => x.name === t);
    if (existing) { if (!tagIds.includes(existing.id)) setTagIds([...tagIds, existing.id]); }
    else if (!newTags.includes(t)) setNewTags([...newTags, t]);
    setText('');
  };
  return (
    <div className="stack tagpicker">
      {lookups.tagCategories.filter((c) => c.isManaged).map((c) => (
        <fieldset key={c.id} style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ fontWeight: 600 }}>{c.name} <span className="muted small">(keuzelijst)</span></legend>
          <div className="opts">
            {c.tags.map((t) => (
              <button type="button" key={t.id} className={`chip${tagIds.includes(t.id) ? ' active' : ''}`} aria-pressed={tagIds.includes(t.id)} onClick={() => toggle(t.id)}>
                {t.name}
              </button>
            ))}
            {!c.tags.length && <span className="muted small">Nog geen waarden — de beheerder kan ze toevoegen.</span>}
          </div>
        </fieldset>
      ))}
      <div>
        <span className="label" style={{ fontWeight: 600, display: 'block' }}>Vrije tags</span>
        <div className="opts" style={{ marginBottom: 8 }}>
          {lookups.tagCategories.filter((c) => !c.isManaged).flatMap((c) => c.tags).filter((t) => tagIds.includes(t.id)).map((t) => (
            <button type="button" key={t.id} className="chip active" onClick={() => toggle(t.id)} aria-label={`Tag ${t.name} verwijderen`}>#{t.name} <span className="x">×</span></button>
          ))}
          {newTags.map((t) => (
            <button type="button" key={t} className="chip active" onClick={() => setNewTags(newTags.filter((x) => x !== t))} aria-label={`Nieuwe tag ${t} verwijderen`}>#{t} (nieuw) <span className="x">×</span></button>
          ))}
        </div>
        <div className="row" style={{ flexWrap: 'nowrap' }}>
          <input type="text" value={text} maxLength={60} placeholder="Typ een tag en druk op Enter (bv. open boek)"
            aria-label="Vrije tag toevoegen" onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addFree(); } }} />
          <button type="button" className="btn" onClick={addFree}>Toevoegen</button>
        </div>
        {suggestions.length > 0 && (
          <div className="opts" aria-label="Suggesties">
            <span className="small muted">Bestaande tags:</span>
            {suggestions.map((t) => <button type="button" key={t.id} className="chip" onClick={() => { toggle(t.id); setText(''); }}>#{t.name}</button>)}
          </div>
        )}
      </div>
    </div>
  );
}

function FilesManager({ m, limits, onDone }) {
  const toast = useToast();
  const [files, setFiles] = useState([]);
  const [replace, setReplace] = useState([]);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [progress, setProgress] = useState(null);
  const [error, setError] = useState('');
  const [removeFile, setRemoveFile] = useState(null);
  const submit = async () => {
    setError('');
    const fd = new FormData();
    fd.append('changeNote', note);
    fd.append('confirmPrivacy', String(confirm));
    fd.append('replaceFileIds', replace.join(','));
    files.forEach((f) => fd.append('files', f, f.name));
    try {
      setProgress(0);
      const r = await upload(`/api/materials/${m.id}/files`, fd, setProgress);
      toast(`Nieuwe versie ${r.version} opgeslagen.`);
      if (r.duplicates?.length) toast(`Let op: identiek bestand bestaat al bij "${r.duplicates[0].title}".`, 'err');
      setFiles([]); setReplace([]); setNote(''); setConfirm(false);
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setProgress(null);
    }
  };
  return (
    <section className="panel" aria-labelledby="h-fm">
      <h2 id="h-fm">Bestanden (nieuwe versie)</h2>
      <p className="muted small">Elke wijziging aan de bestanden maakt een nieuwe versie. Oude bestanden blijven bewaard in de versiegeschiedenis.</p>
      <ul className="file-list" style={{ marginBottom: '1rem' }}>
        {m.files.map((f) => (
          <li key={f.id} className="file-item">
            <span className="file-kind">{fileKind(f.name)}</span>
            <div style={{ flex: 1 }}><div className="fname">{f.name}</div><div className="small muted">{fmtBytes(f.size)} · v{f.addedInVersion}</div></div>
            <label className="checkbox small">
              <input type="checkbox" checked={replace.includes(f.id)} onChange={() => setReplace(replace.includes(f.id) ? replace.filter((x) => x !== f.id) : [...replace, f.id])} />
              wordt vervangen door upload
            </label>
            {m.files.length > 1 && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setRemoveFile(f)}>Uit huidige versie halen</button>}
          </li>
        ))}
      </ul>
      <div className="stack">
        <PrivacyWarning />
        <Dropzone files={files} setFiles={setFiles} limits={limits} />
        <Field label="Wat is er veranderd?" hint="Komt in de versiegeschiedenis, bv. 'vraag 4 herschreven'.">
          <input type="text" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} />
        </Field>
        <label className="checkbox">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          <span>Ik bevestig dat deze bestanden geen (niet-geanonimiseerde) leerlinggegevens bevatten.<span className="req">*</span></span>
        </label>
        {progress !== null && <div className="progress" aria-label="Uploadvoortgang"><div style={{ width: `${progress}%` }} /></div>}
        {error && <Notice kind="err" role="alert">{error}</Notice>}
        <div><button type="button" className="btn btn-primary" disabled={!files.length || !confirm || progress !== null} onClick={submit}><Icon name="download" /> Bestanden uploaden</button></div>
      </div>
      {removeFile && (
        <ConfirmModal title="Bestand uit huidige versie halen?" confirmLabel="Uit huidige versie halen" onClose={() => setRemoveFile(null)}
          onConfirm={async () => { await api(`/api/materials/${m.id}/files/${removeFile.id}`, { method: 'DELETE' }); toast('Bestand verwijderd uit de huidige versie.'); onDone(); }}>
          <p>"{removeFile.name}" blijft bewaard in de versiegeschiedenis en kan nog gedownload worden via oudere versies.</p>
        </ConfirmModal>
      )}
    </section>
  );
}

export default function MaterialForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const lookups = useLookups();
  const nav = useNavigate();
  const toast = useToast();
  const [m, setM] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [f, setF] = useState({
    title: '', description: '', usageTips: '', subjectId: '', gradeId: '', schoolYearId: '', typeId: '',
    languageCode: 'nl', streamIds: [], tagIds: [], newTags: [], status: 'gepubliceerd', changeNote: '',
  });
  const [files, setFiles] = useState([]);
  const [alsoInUse, setAlsoInUse] = useState(true);
  const [confirmPrivacy, setConfirmPrivacy] = useState(false);
  const [errors, setErrors] = useState({});
  const [formErr, setFormErr] = useState('');
  const [progress, setProgress] = useState(null);

  const loadMaterial = () =>
    api(`/api/materials/${id}`)
      .then((d) => {
        if (!d.permissions.edit) return setLoadErr('Je mag dit materiaal niet aanpassen.');
        setM(d);
        setF((x) => ({
          ...x, title: d.title, description: d.description || '', usageTips: d.usageTips || '', subjectId: d.subjectId || '',
          gradeId: d.gradeId || '', schoolYearId: d.schoolYearId || '', typeId: d.typeId || '', languageCode: d.language || 'nl',
          streamIds: d.streamList.map((s) => s.id), tagIds: d.tagList.map((t) => t.id), newTags: [], status: d.status,
        }));
      })
      .catch((e) => setLoadErr(e.message));

  useEffect(() => {
    if (isEdit) loadMaterial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => {
    if (!isEdit && lookups && !f.schoolYearId) {
      const cur = lookups.schoolYears.find((y) => y.isCurrent);
      if (cur) setF((x) => ({ ...x, schoolYearId: cur.id }));
    }
  }, [lookups, isEdit, f.schoolYearId]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const statuses = useMemo(() => (m ? m.permissions.statuses : ['concept', 'gepubliceerd']), [m]);

  if (loadErr) return <Notice kind="err">{loadErr}</Notice>;
  if (!lookups || (isEdit && !m)) return <Spinner />;

  const validate = () => {
    const e = {};
    if (f.title.trim().length < 3) e.title = 'Titel is verplicht (minstens 3 tekens).';
    for (const [k, l] of [['typeId', 'Type'], ['subjectId', 'Vak'], ['gradeId', 'Leerjaar'], ['schoolYearId', 'Schooljaar'], ['languageCode', 'Taal']]) if (!f[k]) e[k] = `${l} is verplicht.`;
    if (!isEdit && !files.length) e.files = 'Voeg minstens één bestand toe.';
    if (!isEdit && !confirmPrivacy) e.confirmPrivacy = 'Bevestiging is verplicht.';
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setFormErr('');
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setFormErr('Vul de verplichte velden aan (gemarkeerd met *).');
      document.querySelector('.invalid, .err')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const meta = {
      ...f,
      subjectId: Number(f.subjectId), gradeId: Number(f.gradeId), schoolYearId: Number(f.schoolYearId), typeId: Number(f.typeId),
    };
    try {
      if (isEdit) {
        await api(`/api/materials/${id}`, { method: 'PUT', body: meta });
        toast('Wijzigingen opgeslagen (nieuwe versie).');
        nav(`/materiaal/${id}`);
      } else {
        const fd = new FormData();
        fd.append('meta', JSON.stringify({ ...meta, alsoInUse, confirmPrivacy }));
        files.forEach((file) => fd.append('files', file, file.name));
        setProgress(0);
        const r = await upload('/api/materials', fd, setProgress);
        toast('Materiaal toegevoegd. Bedankt om te delen!');
        if (r.duplicates?.length) toast(`Let op: een identiek bestand bestaat al bij "${r.duplicates[0].title}".`, 'err');
        nav(`/materiaal/${r.id}`);
      }
    } catch (err) {
      setProgress(null);
      setErrors(err.data?.errors || {});
      setFormErr(err.message);
    }
  };

  const step = (n, title) => (
    <div className="row" style={{ marginBottom: '0.9rem' }}>
      <span className="step-num" aria-hidden="true">{n}</span>
      <h2 style={{ margin: 0 }}>{title}</h2>
    </div>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{isEdit ? 'Materiaal bewerken' : 'Materiaal toevoegen'}</h1>
          <p className="sub">{isEdit ? m.title : 'Velden met * zijn verplicht. Goede metadata maakt je materiaal vindbaar voor collega\'s.'}</p>
        </div>
        <span className="spacer" />
        <Link className="btn" to={isEdit ? `/materiaal/${id}` : '/'}>Annuleren</Link>
      </div>

      <form onSubmit={submit} noValidate className="stack" style={{ maxWidth: 900 }}>
        {!isEdit && (
          <section className="panel">
            {step(1, 'Bestanden')}
            <div className="stack">
              <PrivacyWarning />
              <Dropzone files={files} setFiles={setFiles} limits={lookups.upload} />
              {errors.files && <div className="err" role="alert">{errors.files}</div>}
            </div>
          </section>
        )}

        <section className="panel">
          {step(isEdit ? 1 : 2, 'Gegevens')}
          <div className="stack">
            <Field label="Titel" required error={errors.title} hint="Bv. 'Kerstproefwerk goniometrie — rechthoekige driehoeken'">
              <input type="text" value={f.title} onChange={set('title')} maxLength={200} required />
            </Field>
            <div className="grid-2">
              <Field label="Type materiaal" required error={errors.typeId}>
                <select value={f.typeId} onChange={set('typeId')} required>
                  <option value="">— kies —</option>
                  {lookups.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
              <Field label="Vak" required error={errors.subjectId}>
                <select value={f.subjectId} onChange={set('subjectId')} required>
                  <option value="">— kies —</option>
                  {lookups.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Field label="Leerjaar" required error={errors.gradeId}>
                <select value={f.gradeId} onChange={set('gradeId')} required>
                  <option value="">— kies —</option>
                  {lookups.grades.map((g) => <option key={g.id} value={g.id}>{g.name}{g.graad ? ` (${g.graad}e graad)` : ''}</option>)}
                </select>
              </Field>
              <Field label="Schooljaar (gemaakt/gebruikt)" required error={errors.schoolYearId}>
                <select value={f.schoolYearId} onChange={set('schoolYearId')} required>
                  <option value="">— kies —</option>
                  {lookups.schoolYears.map((y) => <option key={y.id} value={y.id}>{y.label}{y.isCurrent ? ' (huidig)' : ''}</option>)}
                </select>
              </Field>
              <Field label="Taal" required error={errors.languageCode}>
                <select value={f.languageCode} onChange={set('languageCode')} required>
                  {lookups.languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
                </select>
              </Field>
            </div>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label" style={{ fontWeight: 600, marginBottom: 4 }}>Richting(en) <span className="muted small">— optioneel, laat leeg als het voor alle richtingen geldt</span></legend>
              <div className="quick" style={{ marginTop: 4 }}>
                {lookups.streams.map((s) => {
                  const on = f.streamIds.includes(s.id);
                  return (
                    <button type="button" key={s.id} className={`chip${on ? ' active' : ''}`} aria-pressed={on}
                      onClick={() => setF({ ...f, streamIds: on ? f.streamIds.filter((x) => x !== s.id) : [...f.streamIds, s.id] })}>
                      {s.name}
                    </button>
                  );
                })}
              </div>
            </fieldset>
            <Field label="Korte omschrijving" error={errors.description} hint="Inhoud, duur, toegelaten hulpmiddelen… Geen namen van leerlingen.">
              <textarea value={f.description} onChange={set('description')} maxLength={5000} />
            </Field>
            <Field label="Gebruikstips voor collega's" error={errors.usageTips} hint="Optioneel: wat werkte goed, wat moet je aanpassen?">
              <textarea value={f.usageTips} onChange={set('usageTips')} maxLength={5000} />
            </Field>
          </div>
        </section>

        <section className="panel">
          {step(isEdit ? 2 : 3, 'Tags')}
          <p className="muted small">Kies thema's en leerplandoelen uit de keuzelijst en voeg eventueel vrije tags toe. Tags maken zoeken veel makkelijker.</p>
          <TagPicker lookups={lookups} tagIds={f.tagIds} setTagIds={(v) => setF({ ...f, tagIds: v })} newTags={f.newTags} setNewTags={(v) => setF({ ...f, newTags: v })} />
          {(errors.tagIds || errors.newTags) && <div className="err">{errors.tagIds || errors.newTags}</div>}
        </section>

        <section className="panel">
          {step(isEdit ? 3 : 4, isEdit ? 'Status en opslaan' : 'Publiceren')}
          <div className="stack">
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label" style={{ fontWeight: 600 }}>Status</legend>
              {statuses.map((s) => (
                <label key={s} className="checkbox" style={{ marginTop: 6 }}>
                  <input type="radio" name="status" checked={f.status === s} onChange={() => setF({ ...f, status: s })} />
                  <span>
                    <strong>{STATUS_LABELS[s]}</strong>{' '}
                    <span className="muted small">
                      {s === 'concept' && '— enkel zichtbaar voor jou en de vakgroepbeheerder'}
                      {s === 'gepubliceerd' && '— zichtbaar voor alle collega\'s'}
                      {s === 'gearchiveerd' && '— niet meer actief, wel raadpleegbaar'}
                    </span>
                  </span>
                </label>
              ))}
            </fieldset>
            {isEdit ? (
              <Field label="Wat heb je aangepast?" hint="Komt in de versiegeschiedenis.">
                <input type="text" value={f.changeNote} onChange={set('changeNote')} maxLength={300} />
              </Field>
            ) : (
              <>
                <label className="checkbox">
                  <input type="checkbox" checked={alsoInUse} onChange={(e) => setAlsoInUse(e.target.checked)} />
                  <span>Ik gebruik dit materiaal zelf (nog) — toon mij als actieve gebruiker</span>
                </label>
                <label className={`checkbox${errors.confirmPrivacy ? ' invalid' : ''}`}>
                  <input type="checkbox" checked={confirmPrivacy} onChange={(e) => setConfirmPrivacy(e.target.checked)} />
                  <span>
                    Ik bevestig dat de documenten <strong>geen leerlinggegevens</strong> (namen, punten, ingevulde kopijen…) bevatten of geanonimiseerd zijn.
                    <span className="req" aria-hidden="true">*</span>
                  </span>
                </label>
                {errors.confirmPrivacy && <div className="err">{errors.confirmPrivacy}</div>}
              </>
            )}
            {progress !== null && (
              <div>
                <div className="small muted">Uploaden… {progress}%</div>
                <div className="progress"><div style={{ width: `${progress}%` }} /></div>
              </div>
            )}
            {formErr && <Notice kind="err" role="alert">{formErr}</Notice>}
            <div className="row">
              <button className="btn btn-primary btn-lg" disabled={progress !== null}>
                <Icon name="check" /> {isEdit ? 'Wijzigingen opslaan' : 'Materiaal toevoegen'}
              </button>
              <Link className="btn btn-lg" to={isEdit ? `/materiaal/${id}` : '/'}>Annuleren</Link>
            </div>
          </div>
        </section>
      </form>

      {isEdit && (
        <div style={{ maxWidth: 900, marginTop: '1rem' }}>
          <FilesManager m={m} limits={lookups.upload} onDone={loadMaterial} />
        </div>
      )}
    </>
  );
}
