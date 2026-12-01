import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, upload } from '../../shared/api.js';
import { Spinner, Icon, Notice, useToast, ConfirmModal } from '../../shared/ui.jsx';
import { fmtBytes, fileKind } from '../../shared/format.js';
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
    <strong>Enkel geanonimiseerde documenten.</strong> Geen namen van leerlingen, punten, ingevulde kopijen of foto's.
  </Notice>
);

/** Klaskeuze: chips per leerjaar. */
function ClassPicker({ classes, value, onChange, error }) {
  const groups = [];
  for (const c of classes) {
    const g = c.grade || 'Overige';
    let grp = groups.find((x) => x.name === g);
    if (!grp) groups.push((grp = { name: g, items: [] }));
    grp.items.push(c);
  }
  const toggle = (id) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);
  return (
    <fieldset className={`classpicker${error ? ' invalid' : ''}`}>
      <legend className="label">Voor welke klas(sen)?<span className="req" aria-hidden="true">*</span><span className="sr-only"> (verplicht)</span></legend>
      {!classes.length && <Notice kind="info">Er zijn nog geen klassen. De beheerder kan ze toevoegen via Beheer → Klassen.</Notice>}
      {groups.map((g) => (
        <div key={g.name} className="cp-row">
          <span className="cp-grade">{g.name}</span>
          <div className="quick" style={{ marginTop: 0 }}>
            {g.items.map((c) => {
              const on = value.includes(c.id);
              return (
                <button type="button" key={c.id} className={`chip${on ? ' active' : ''}`} aria-pressed={on} onClick={() => toggle(c.id)}>
                  {c.name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {error && <div className="err" role="alert">{error}</div>}
    </fieldset>
  );
}

const titleFromFile = (name) =>
  name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());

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
        <strong>{files.length ? 'Nog een bestand toevoegen' : 'Sleep je bestand hierheen of klik om te kiezen'}</strong>
        <span className="small muted">
          Meerdere bestanden mag (bv. proefwerk + verbetersleutel) · PDF, Word, PowerPoint, Excel, ZIP · max. {limits.maxMb} MB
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
    <section aria-label="Bestanden beheren">
      <p className="muted small">Oude bestanden blijven bewaard in de versiegeschiedenis.</p>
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
    title: '', subjectId: '', classIds: [], periodId: '',
    typeId: '', schoolYearId: '', languageCode: 'nl', description: '', usageTips: '',
    tagIds: [], newTags: [], status: 'gepubliceerd', changeNote: '',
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
          ...x, title: d.title, subjectId: d.subjectId || '', classIds: d.classList.map((c) => c.id), periodId: d.periodId || '',
          typeId: d.typeId || '', schoolYearId: d.schoolYearId || '', languageCode: d.language || 'nl',
          description: d.description || '', usageTips: d.usageTips || '',
          tagIds: d.tagList.map((t) => t.id), newTags: [], status: d.status,
        }));
      })
      .catch((e) => setLoadErr(e.message));

  useEffect(() => {
    if (isEdit) loadMaterial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // standaardwaarden voor nieuw materiaal
  useEffect(() => {
    if (isEdit || !lookups) return;
    setF((x) => ({
      ...x,
      schoolYearId: x.schoolYearId || lookups.schoolYears.find((y) => y.isCurrent)?.id || lookups.schoolYears[0]?.id || '',
      typeId: x.typeId || lookups.types.find((t) => t.name === 'Proefwerk')?.id || lookups.types[0]?.id || '',
    }));
  }, [lookups, isEdit]);

  // titel automatisch uit de eerste bestandsnaam
  const onFiles = (list) => {
    setFiles(list);
    if (!isEdit && list.length && !f.title.trim()) setF((x) => ({ ...x, title: titleFromFile(list[0].name) }));
  };

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const statuses = useMemo(() => (m ? m.permissions.statuses : ['concept', 'gepubliceerd']), [m]);

  if (loadErr) return <Notice kind="err">{loadErr}</Notice>;
  if (!lookups || (isEdit && !m)) return <Spinner />;

  const validate = () => {
    const e = {};
    if (!isEdit && !files.length) e.files = 'Kies een bestand.';
    if (f.title.trim().length < 3) e.title = 'Geef een titel (minstens 3 tekens).';
    if (!f.subjectId) e.subjectId = 'Kies een vak.';
    if (!f.classIds.length) e.classIds = 'Kies minstens één klas.';
    if (!isEdit && !confirmPrivacy) e.confirmPrivacy = 'Vink dit aan om te kunnen uploaden.';
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    setFormErr('');
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) {
      setTimeout(() => document.querySelector('.invalid, .err')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 0);
      return;
    }
    const num = (v) => (v === '' || v == null ? null : Number(v));
    const meta = {
      title: f.title, subjectId: num(f.subjectId), classIds: f.classIds, periodId: num(f.periodId),
      typeId: num(f.typeId), schoolYearId: num(f.schoolYearId), languageCode: f.languageCode,
      description: f.description, usageTips: f.usageTips, tagIds: f.tagIds, newTags: f.newTags, status: f.status,
    };
    try {
      if (isEdit) {
        await api(`/api/materials/${id}`, { method: 'PUT', body: { ...meta, changeNote: f.changeNote } });
        toast('Wijzigingen opgeslagen.');
        nav(`/materiaal/${id}`);
      } else {
        const fd = new FormData();
        fd.append('meta', JSON.stringify({ ...meta, alsoInUse, confirmPrivacy }));
        files.forEach((file) => fd.append('files', file, file.name));
        setProgress(0);
        const r = await upload('/api/materials', fd, setProgress);
        toast('Proefwerk opgeslagen. Bedankt om te delen!');
        if (r.duplicates?.length) toast(`Let op: hetzelfde bestand staat al bij "${r.duplicates[0].title}".`, 'err');
        nav(`/materiaal/${r.id}`);
      }
    } catch (err) {
      setProgress(null);
      setErrors(err.data?.errors || {});
      setFormErr(err.message);
    }
  };

  const detailsFilled = Boolean(f.description || f.usageTips || f.tagIds.length || f.newTags.length || f.status === 'concept');

  return (
    <div className="narrow">
      <div className="page-head">
        <div>
          <h1>{isEdit ? 'Gegevens aanpassen' : 'Proefwerk uploaden'}</h1>
          <p className="sub">{isEdit ? m.title : 'Kies het bestand en duid aan voor welk vak en welke klas het is.'}</p>
        </div>
      </div>

      <form onSubmit={submit} noValidate className="panel stack upload-form">
        {!isEdit && (
          <div>
            <Dropzone files={files} setFiles={onFiles} limits={lookups.upload} />
            {errors.files && <div className="err" role="alert">{errors.files}</div>}
          </div>
        )}

        <Field label="Titel" required error={errors.title} hint={!isEdit ? 'Wordt automatisch ingevuld uit de bestandsnaam — pas gerust aan.' : undefined}>
          <input type="text" value={f.title} onChange={set('title')} maxLength={200} placeholder="bv. Proefwerk goniometrie" />
        </Field>

        <div className="grid-2">
          <Field label="Vak" required error={errors.subjectId}>
            <select value={f.subjectId} onChange={set('subjectId')}>
              <option value="">— kies een vak —</option>
              {lookups.subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Periode" error={errors.periodId}>
            <select value={f.periodId} onChange={set('periodId')}>
              <option value="">— geen / niet van toepassing —</option>
              {lookups.periods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </Field>
        </div>

        <ClassPicker classes={lookups.classes} value={f.classIds} onChange={(v) => setF({ ...f, classIds: v })} error={errors.classIds} />

        <details className="more" open={detailsFilled || undefined}>
          <summary>Meer details <span className="muted small">— type, schooljaar, omschrijving, tags (optioneel)</span></summary>
          <div className="stack" style={{ marginTop: '1rem' }}>
            <div className="grid-3">
              <Field label="Type">
                <select value={f.typeId} onChange={set('typeId')}>
                  {lookups.types.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </Field>
              <Field label="Schooljaar">
                <select value={f.schoolYearId} onChange={set('schoolYearId')}>
                  {lookups.schoolYears.map((y) => <option key={y.id} value={y.id}>{y.label}{y.isCurrent ? ' (huidig)' : ''}</option>)}
                </select>
              </Field>
              <Field label="Taal">
                <select value={f.languageCode} onChange={set('languageCode')}>
                  {lookups.languages.map((l) => <option key={l.code} value={l.code}>{l.name}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Korte omschrijving" error={errors.description} hint="Inhoud, duur, toegelaten hulpmiddelen…">
              <textarea value={f.description} onChange={set('description')} maxLength={5000} rows={3} />
            </Field>
            <Field label="Tips voor collega's" error={errors.usageTips}>
              <textarea value={f.usageTips} onChange={set('usageTips')} maxLength={5000} rows={2} />
            </Field>
            <div>
              <span className="label" style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>Tags</span>
              <TagPicker lookups={lookups} tagIds={f.tagIds} setTagIds={(v) => setF({ ...f, tagIds: v })} newTags={f.newTags} setNewTags={(v) => setF({ ...f, newTags: v })} />
              {(errors.tagIds || errors.newTags) && <div className="err">{errors.tagIds || errors.newTags}</div>}
            </div>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="label" style={{ fontWeight: 600 }}>Zichtbaarheid</legend>
              {statuses.map((s) => (
                <label key={s} className="checkbox" style={{ marginTop: 6 }}>
                  <input type="radio" name="status" checked={f.status === s} onChange={() => setF({ ...f, status: s })} />
                  <span>
                    {s === 'gepubliceerd' && <>Zichtbaar voor alle collega's</>}
                    {s === 'concept' && <>Concept — enkel voor mij en de vakgroepbeheerder</>}
                    {s === 'gearchiveerd' && <>Gearchiveerd — niet meer actief, wel raadpleegbaar</>}
                  </span>
                </label>
              ))}
            </fieldset>
          </div>
        </details>

        {isEdit ? (
          <Field label="Wat heb je aangepast?" hint="Optioneel — komt in de versiegeschiedenis.">
            <input type="text" value={f.changeNote} onChange={set('changeNote')} maxLength={300} />
          </Field>
        ) : (
          <div className="stack">
            <PrivacyWarning />
            <label className={`checkbox${errors.confirmPrivacy ? ' invalid' : ''}`}>
              <input type="checkbox" checked={confirmPrivacy} onChange={(e) => setConfirmPrivacy(e.target.checked)} />
              <span>Dit document bevat <strong>geen leerlinggegevens</strong>.<span className="req" aria-hidden="true">*</span></span>
            </label>
            {errors.confirmPrivacy && <div className="err">{errors.confirmPrivacy}</div>}
            <label className="checkbox">
              <input type="checkbox" checked={alsoInUse} onChange={(e) => setAlsoInUse(e.target.checked)} />
              <span>Ik gebruik dit proefwerk zelf nog</span>
            </label>
          </div>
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
            <Icon name={isEdit ? 'check' : 'download'} /> {isEdit ? 'Opslaan' : 'Uploaden'}
          </button>
          <Link className="btn btn-lg btn-ghost" to={isEdit ? `/materiaal/${id}` : '/'}>Annuleren</Link>
        </div>
      </form>

      {isEdit && (
        <details className="panel more" style={{ marginTop: '1rem' }}>
          <summary><strong>Bestanden vervangen of toevoegen</strong> <span className="muted small">— maakt een nieuwe versie</span></summary>
          <div style={{ marginTop: '1rem' }}>
            <FilesManager m={m} limits={lookups.upload} onDone={loadMaterial} />
          </div>
        </details>
      )}
    </div>
  );
}
