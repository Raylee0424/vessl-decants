import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ImagePlus, Trash2 } from 'lucide-react';
import { CONCENTRATIONS, FAMILIES, SEASONS, SIZES } from '../../shared/constants.js';
import { parseFragranticaUrl } from '../../shared/fragrantica.js';
import CardScanner from './CardScanner.jsx';
import ProfileFields, { blankProfile, profileFromForm, profileToForm } from './ProfileFields.jsx';
import { GuardedLink, useAdmin, useDirty } from './ctx.jsx';
import { ErrorBox, Field, Loading, btnDanger, btnPrimary, btnSecondary, inputCls } from './ui.jsx';

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

// Images dragged or copied from another page can carry text and HTML beside the image itself.
const imageIn = (transfer) => {
  const files = Array.from(transfer?.files || []);
  return files.find((f) => f.type.startsWith('image/')) || files[0];
};
const carriesContent = (transfer) => ['Files', 'text/uri-list'].some((t) => transfer?.types?.includes(t));

const split = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
const join = (a) => (a || []).join(', ');

const blank = () => ({
  brand: '', name: '', fragranticaUrl: '', concentration: '', family: '', seasons: [],
  top: '', heart: '', base: '', general: '', profile: blankProfile(), longevity: '', sillage: '', description: '',
  prices: Object.fromEntries(SIZES.map((s) => [s, ''])),
  inStock: true, published: false, featured: false,
});

function fromRecord(r) {
  return {
    brand: r.brand || '', name: r.name || '', fragranticaUrl: r.fragranticaUrl || '',
    concentration: r.concentration || '', family: r.family || '', seasons: r.seasons || [],
    top: join(r.notes?.top), heart: join(r.notes?.heart), base: join(r.notes?.base), general: join(r.notes?.general), profile: profileToForm(r.profile),
    longevity: r.longevity ? String(r.longevity) : '', sillage: r.sillage ? String(r.sillage) : '',
    description: r.description || '',
    prices: Object.fromEntries(SIZES.map((s) => [s, r.prices?.[s] ? String(r.prices[s]) : ''])),
    inStock: r.inStock !== false, published: !!r.published, featured: !!r.featured,
  };
}

export default function FragranceForm() {
  const { id: routeId } = useParams();
  const { call, dirtyRef } = useAdmin();
  const navigate = useNavigate();
  const [form, setForm] = useState(blank);
  const [base, setBase] = useState(null);
  const [record, setRecord] = useState(null);
  const [others, setOthers] = useState([]);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState('');
  const [loading, setLoading] = useState(!!routeId);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [notice, setNotice] = useState('');
  const [imgError, setImgError] = useState('');
  const [linkTouched, setLinkTouched] = useState(false);
  const [drag, setDrag] = useState(false);
  const createdId = useRef(null);
  const fileInput = useRef(null);
  const alive = useRef(true);
  const id = routeId || createdId.current;

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // load record and the other fragrances (for duplicate links)
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const list = await call('/admin/fragrances');
        if (!off) setOthers(list.fragrances || []);
      } catch { /* duplicate check is optional */ }
      if (!routeId) { setBase(JSON.stringify({ f: blank(), file: '' })); return; }
      try {
        const d = await call(`/admin/fragrances/${routeId}`);
        if (off) return;
        const r = d.fragrance || d;
        const f = fromRecord(r);
        setRecord(r); setForm(f); setBase(JSON.stringify({ f, file: '' }));
      } catch (e) {
        if (!off && e.status !== 401) setLoadError(e.status === 404 ? 'That fragrance no longer exists.' : e.message || 'Could not load this fragrance.');
      } finally {
        if (!off) setLoading(false);
      }
    })();
    return () => { off = true; };
  }, [routeId]); // eslint-disable-line

  // preview URL lifecycle
  useEffect(() => {
    if (!file) { setPreview(''); return undefined; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const snapshot = JSON.stringify({ f: form, file: file ? `${file.name}:${file.size}` : '' });
  const dirty = base !== null && snapshot !== base;
  useDirty(dirty);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const parsed = useMemo(() => parseFragranticaUrl(form.fragranticaUrl.trim()), [form.fragranticaUrl]);

  const duplicate = useMemo(() => {
    if (!parsed) return null;
    return others.find((o) => {
      if (String(o.id) === String(id)) return false;
      if (!o.fragranticaUrl) return false;
      const p = parseFragranticaUrl(o.fragranticaUrl);
      return o.fragranticaUrl === parsed.url || (p && p.id === parsed.id);
    }) || null;
  }, [parsed, others, id]);

  const onLink = (text) => {
    const p = parseFragranticaUrl(text.trim());
    setForm((f) => ({
      ...f,
      fragranticaUrl: text,
      brand: p && !f.brand.trim() ? p.brand : f.brand,
      name: p && !f.name.trim() ? p.name : f.name,
    }));
  };
  const differs = parsed && ((form.brand.trim() && form.brand.trim() !== parsed.brand) || (form.name.trim() && form.name.trim() !== parsed.name));

  const pick = (f) => {
    setImgError('');
    if (!f) return;
    if (!TYPES.includes(f.type)) { setImgError('Use a JPEG, PNG, WebP or AVIF image.'); return; }
    if (f.size > MAX_BYTES) { setImgError('That image is over 8 MB. Choose a smaller one.'); return; }
    setFile(f);
  };

  const drop = (e) => {
    e.preventDefault();
    setDrag(false);
    const f = imageIn(e.dataTransfer);
    if (f) pick(f);
    else setImgError('Your browser shared only a link to that image. On the page it came from, right-click the image and choose Copy Image, then paste it here with Command+V or Ctrl+V.');
  };

  // Paste works anywhere on the form. A missed drop must not open the image and lose the form.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    const onPaste = (e) => {
      const f = Array.from(e.clipboardData?.files || []).find((x) => x.type.startsWith('image/'));
      if (!f) return;
      e.preventDefault();
      pickRef.current(f);
    };
    const guard = (e) => {
      const typing = e.target instanceof Element && e.target.closest('input, textarea');
      if (carriesContent(e.dataTransfer) && !(typing && !e.dataTransfer.types.includes('Files'))) e.preventDefault();
    };
    window.addEventListener('paste', onPaste);
    window.addEventListener('dragover', guard);
    window.addEventListener('drop', guard);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', guard);
      window.removeEventListener('drop', guard);
    };
  }, []);

  // Fills what is empty and never replaces typed text, except the profile and seasons, which the card owns.
  const applyDraft = (d) => {
    const next = { ...form };
    const kept = [];
    for (const [k, label] of [['brand', 'brand'], ['name', 'name']]) {
      if (!d[k]) continue;
      if (!form[k].trim()) next[k] = d[k];
      else if (form[k].trim() !== d[k]) kept.push(label);
    }
    const tiers = ['top', 'heart', 'base', 'general'];
    if (tiers.some((t) => d.notes[t].length)) {
      if (tiers.some((t) => form[t].trim())) kept.push('notes');
      else for (const t of tiers) next[t] = join(d.notes[t]);
    }
    const p = profileToForm(d.profile);
    next.profile = {
      accords: p.accords.length ? p.accords : form.profile.accords,
      longevity: p.longevity || form.profile.longevity,
      sillage: p.sillage || form.profile.sillage,
      day: p.day || form.profile.day,
      levels: d.profile.seasonLevels ? p.levels : form.profile.levels,
    };
    if (d.seasons.length) next.seasons = d.seasons;
    setForm(next);
    return kept;
  };

  const applyDraftRef = useRef(applyDraft);
  applyDraftRef.current = applyDraft;

  const toggleSeason = (s) => set('seasons', form.seasons.includes(s) ? form.seasons.filter((x) => x !== s) : [...form.seasons, s]);

  const buildBody = () => {
    const errs = {};
    const prices = {};
    for (const s of SIZES) {
      const v = form.prices[s].trim();
      if (!v) { prices[s] = null; continue; }
      const n = Number(v);
      if (!/^\d+$/.test(v) || n < 1 || n > 1000000) errs[`prices.${s}`] = 'Use a whole number from 1 to 1,000,000.';
      else prices[s] = n;
    }
    const prof = profileFromForm(form.profile);
    if (prof.error) errs.profile = prof.error;
    if (!form.brand.trim()) errs.brand = 'Enter a brand.';
    if (!form.name.trim()) errs.name = 'Enter a name.';
    if (Object.keys(errs).length) return { errs };
    return {
      body: {
        brand: form.brand.trim(), name: form.name.trim(),
        fragranticaUrl: form.fragranticaUrl.trim(),
        concentration: form.concentration || null, family: form.family || null,
        seasons: form.seasons,
        notes: { top: split(form.top), heart: split(form.heart), base: split(form.base), general: split(form.general) },
        profile: prof.profile,
        longevity: form.longevity ? Number(form.longevity) : null,
        sillage: form.sillage ? Number(form.sillage) : null,
        description: form.description.trim(),
        prices,
        inStock: form.inStock, published: form.published, featured: form.featured,
      },
    };
  };

  const save = async (e) => {
    e.preventDefault();
    setError(''); setNotice(''); setFields({});
    const { body, errs } = buildBody();
    if (errs) { setFields(errs); setError('Fix the highlighted fields and save again.'); return; }
    setSaving(true);
    let saved;
    try {
      if (id) {
        saved = (await call(`/admin/fragrances/${id}`, { method: 'PUT', body })).fragrance;
      } else {
        saved = (await call('/admin/fragrances', { method: 'POST', body })).fragrance;
        createdId.current = String(saved.id);
      }
    } catch (err) {
      if (alive.current) { setError(err.message || 'Could not save.'); setFields(err.fields || {}); setSaving(false); }
      return;
    }
    const sid = String(saved.id);
    let finalRec = saved;
    if (file) {
      try {
        finalRec = (await call(`/admin/fragrances/${sid}/image`, { method: 'PUT', raw: file, type: file.type })).fragrance || saved;
      } catch (err) {
        if (!alive.current) return;
        // keep record and form; mark text as saved so retry only re-uploads
        setBase(JSON.stringify({ f: form, file: '' })); // text saved; image still pending, so form stays dirty
        setRecord(saved);
        setError(`${form.brand} ${form.name} was saved, but the image did not upload. ${err.message || ''} Save again to retry the upload.`.replace(/\s+/g, ' '));
        setSaving(false);
        return;
      }
    }
    if (!alive.current) return;
    dirtyRef.current = false;
    setSaving(false);
    const f = fromRecord(finalRec);
    setRecord(finalRec); setForm(f); setFile(null); setBase(JSON.stringify({ f, file: '' }));
    setNotice('Saved.');
    // Both routes render this same instance, so the state set above carries over.
    if (!routeId) navigate(`/admin/fragrances/${sid}`, { replace: true });
  };

  const removeImage = async () => {
    if (!window.confirm('Remove the image from this fragrance?')) return;
    setImgError('');
    try {
      const d = await call(`/admin/fragrances/${id}/image`, { method: 'DELETE' });
      setRecord(d.fragrance || { ...record, image: null });
    } catch (err) {
      setImgError(err.message || 'Could not remove the image.');
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete ${form.brand} ${form.name}? This cannot be undone.`)) return;
    setError('');
    try {
      await call(`/admin/fragrances/${id}`, { method: 'DELETE' });
      dirtyRef.current = false;
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not delete.');
    }
  };

  if (loading) return <Loading>Loading fragrance</Loading>;
  if (loadError) {
    return (
      <div className="space-y-3">
        <ErrorBox>{loadError}</ErrorBox>
        <GuardedLink to="/admin" className={btnSecondary}>Back to fragrances</GuardedLink>
      </div>
    );
  }

  const shownImage = preview || record?.image || '';
  const fe = (k) => fields[k];

  return (
    <form onSubmit={save} noValidate className="max-w-3xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl">{routeId ? `${record?.brand || ''} ${record?.name || ''}`.trim() || 'Edit fragrance' : 'New fragrance'}</h1>
        <GuardedLink to="/admin" className={btnSecondary}>Back to list</GuardedLink>
      </div>

      <ErrorBox>{error}</ErrorBox>
      {notice && <p role="status" className="text-leaf">{notice}</p>}
      {Object.keys(fields).length > 0 && (
        <ul className="list-disc pl-5 text-sm text-danger">
          {Object.entries(fields).map(([k, v]) => <li key={k}>{v}</li>)}
        </ul>
      )}

      <CardScanner onDraft={(d) => applyDraftRef.current(d)} imageIn={imageIn} />

      <section className="space-y-4" aria-labelledby="s-id">
        <h2 id="s-id" className="font-display text-xl">Identity</h2>
        <Field label="Fragrantica link" error={fe('fragranticaUrl')}
          hint="Optional. A valid link fills empty brand and name. Nothing is fetched from Fragrantica.">
          {(p) => (
            <input {...p} type="url" inputMode="url" value={form.fragranticaUrl} className={inputCls}
              placeholder="https://www.fragrantica.com/perfume/..."
              onChange={(e) => onLink(e.target.value)} onBlur={() => setLinkTouched(true)} />
          )}
        </Field>
        {form.fragranticaUrl.trim() && !parsed && linkTouched && (
          <p className="text-sm text-slate">This does not look like a Fragrantica perfume link, so nothing was filled in.</p>
        )}
        {duplicate && (
          <p role="alert" className="text-sm text-danger">
            This link is already used by {duplicate.brand} {duplicate.name}. You can still save, but check you are not adding the same fragrance twice.
          </p>
        )}
        {differs && (
          <div className="rounded bg-glass px-3 py-2 text-sm">
            <p>The link reads as {parsed.brand} {parsed.name}. Your typed text is unchanged.</p>
            <button type="button" className="mt-1 min-h-11 text-leaf underline underline-offset-4"
              onClick={() => setForm((f) => ({ ...f, brand: parsed.brand, name: parsed.name }))}>
              Replace brand and name with these
            </button>
          </div>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Brand" error={fe('brand')}>{(p) => <input {...p} required value={form.brand} onChange={(e) => set('brand', e.target.value)} className={inputCls} />}</Field>
          <Field label="Name" error={fe('name')}>{(p) => <input {...p} required value={form.name} onChange={(e) => set('name', e.target.value)} className={inputCls} />}</Field>
          <Field label="Concentration" error={fe('concentration')}>
            {(p) => (
              <select {...p} value={form.concentration} onChange={(e) => set('concentration', e.target.value)} className={inputCls}>
                <option value="">Not set</option>
                {CONCENTRATIONS.map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
          </Field>
          <Field label="Family" error={fe('family')}>
            {(p) => (
              <select {...p} value={form.family} onChange={(e) => set('family', e.target.value)} className={inputCls}>
                <option value="">Not set</option>
                {FAMILIES.map((c) => <option key={c}>{c}</option>)}
              </select>
            )}
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Seasons</legend>
          <div className="flex flex-wrap gap-x-5">
            {SEASONS.map((s) => (
              <label key={s} className="flex min-h-11 items-center gap-2">
                <input type="checkbox" checked={form.seasons.includes(s)} onChange={() => toggleSeason(s)} className="h-5 w-5 accent-leaf" />
                {s}
              </label>
            ))}
          </div>
          {fe('seasons') && <p className="text-sm text-danger">{fe('seasons')}</p>}
        </fieldset>
      </section>

      <section className="space-y-4" aria-labelledby="s-notes">
        <h2 id="s-notes" className="font-display text-xl">Notes and character</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {[['top', 'Top notes'], ['heart', 'Heart notes'], ['base', 'Base notes'], ['general', 'Notes without a tier']].map(([k, l]) => (
            <Field key={k} label={l} hint="Separate with commas">
              {(p) => <input {...p} value={form[k]} onChange={(e) => set(k, e.target.value)} className={inputCls} placeholder="Bergamot, pink pepper" />}
            </Field>
          ))}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[['longevity', 'Longevity'], ['sillage', 'Sillage']].map(([k, l]) => (
            <Field key={k} label={`${l} (1 to 5)`} error={fe(k)}>
              {(p) => (
                <select {...p} value={form[k]} onChange={(e) => set(k, e.target.value)} className={inputCls}>
                  <option value="">Not set</option>
                  {[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}
                </select>
              )}
            </Field>
          ))}
        </div>
        <Field label="Description" error={fe('description')}>
          {(p) => <textarea {...p} rows={4} value={form.description} onChange={(e) => set('description', e.target.value)} className={inputCls} />}
        </Field>
      </section>

      <ProfileFields value={form.profile} onChange={(v) => set('profile', v)} error={fe('profile')} />

      <section className="space-y-4" aria-labelledby="s-price">
        <h2 id="s-price" className="font-display text-xl">Prices in pesos</h2>
        <p className="text-sm text-slate">Whole numbers. Leave a size blank to hide it.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {SIZES.map((s) => (
            <Field key={s} label={`${s} ml`} error={fe(`prices.${s}`) || fe('prices')}>
              {(p) => (
                <input {...p} inputMode="numeric" value={form.prices[s]}
                  onChange={(e) => setForm((f) => ({ ...f, prices: { ...f.prices, [s]: e.target.value } }))} className={inputCls} />
              )}
            </Field>
          ))}
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="s-img">
        <h2 id="s-img" className="font-display text-xl">Image</h2>
        <div
          onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDrag(true); }}
          onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDrag(false); }}
          onDrop={drop}
          className={`flex flex-col items-start gap-4 rounded border border-dashed p-4 sm:flex-row sm:items-center ${drag ? 'border-leaf bg-glass' : 'border-line'}`}
        >
          <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded bg-glass">
            {shownImage ? <img src={shownImage} alt={`Preview of ${form.brand} ${form.name}`.trim()} className="h-full w-full object-cover" /> : <ImagePlus aria-hidden="true" className="text-slate" />}
          </div>
          <div className="min-w-0">
            <p>Drag an image here from a Fragrantica page or your computer, paste a copied image, or</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={btnSecondary} onClick={() => fileInput.current?.click()}>
                {shownImage ? 'Choose a different image' : 'Choose an image'}
              </button>
              {file && <button type="button" className={btnSecondary} onClick={() => { setFile(null); setImgError(''); }}>Discard new image</button>}
              {!file && record?.image && !record.published && (
                <button type="button" className={btnSecondary} onClick={removeImage}>Remove image</button>
              )}
            </div>
            <input ref={fileInput} type="file" accept={TYPES.join(',')} className="sr-only" tabIndex={-1} aria-label="Image file"
              onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
            {file && <p className="mt-2 break-all text-sm text-slate">{file.name}. It uploads when you save.</p>}
          </div>
        </div>
        <p className="text-sm text-slate">Only use images you have the right to use. JPEG, PNG, WebP or AVIF, up to 8 MB.</p>
        {imgError && <p role="alert" className="text-sm text-danger">{imgError}</p>}
        {fe('image') && <p className="text-sm text-danger">{fe('image')}</p>}
      </section>

      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button type="submit" disabled={saving} className={btnPrimary}>
          {saving ? 'Saving' : id ? 'Save changes' : 'Save fragrance'}
        </button>
        {dirty && !saving && <span className="text-sm text-slate">Unsaved changes</span>}
        {id && <button type="button" onClick={remove} className={`${btnDanger} sm:ml-auto`}><Trash2 size={18} aria-hidden="true" />Delete</button>}
      </div>
    </form>
  );
}
