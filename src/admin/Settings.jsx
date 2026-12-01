import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAdmin, useDirty } from './ctx.jsx';
import { ErrorBox, Field, Loading, btnPrimary, btnSecondary, inputCls } from './ui.jsx';

const CONTACT = [
  ['phone', 'Phone number'], ['email', 'Email'], ['facebook', 'Facebook link'], ['instagram', 'Instagram link'],
];

export default function Settings() {
  const { call } = useAdmin();
  const [data, setData] = useState(null);
  const [base, setBase] = useState('');
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = async () => {
    setLoadError('');
    try {
      const d = await api('/settings');
      const s = {
        contact: { facebook: '', instagram: '', phone: '', email: '', ...d.contact },
        faq: (d.faq || []).map((x) => ({ q: x.q || '', a: x.a || '' })),
      };
      if (!alive.current) return;
      setData(s); setBase(JSON.stringify(s));
    } catch (e) {
      if (alive.current) setLoadError(e.message || 'Could not load settings.');
    }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line

  useDirty(!!data && JSON.stringify(data) !== base);

  const setContact = (k, v) => setData((d) => ({ ...d, contact: { ...d.contact, [k]: v } }));
  const setFaq = (i, k, v) => setData((d) => ({ ...d, faq: d.faq.map((x, j) => (j === i ? { ...x, [k]: v } : x)) }));
  const move = (i, dir) => setData((d) => {
    const j = i + dir;
    if (j < 0 || j >= d.faq.length) return d;
    const faq = [...d.faq];
    [faq[i], faq[j]] = [faq[j], faq[i]];
    return { ...d, faq };
  });

  const save = async (e) => {
    e.preventDefault();
    setError(''); setNotice(''); setFields({});
    const faq = data.faq.filter((x) => x.q.trim() || x.a.trim());
    if (faq.some((x) => !x.q.trim() || !x.a.trim())) {
      setError('Each question needs an answer. Fill in both or remove the entry.');
      return;
    }
    const body = {
      contact: Object.fromEntries(Object.entries(data.contact).map(([k, v]) => [k, v.trim()])),
      faq: faq.map((x) => ({ q: x.q.trim(), a: x.a.trim() })),
    };
    setSaving(true);
    try {
      await call('/admin/settings', { method: 'PUT', body });
      if (!alive.current) return;
      const s = { contact: body.contact, faq: body.faq };
      setData(s); setBase(JSON.stringify(s)); setNotice('Saved.');
    } catch (err) {
      if (alive.current) { setError(err.message || 'Could not save.'); setFields(err.fields || {}); }
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  if (loadError) {
    return (
      <div className="space-y-3">
        <h1 className="font-display text-3xl">Settings</h1>
        <ErrorBox>{loadError}</ErrorBox>
        <button type="button" className={btnSecondary} onClick={load}>Try again</button>
      </div>
    );
  }
  if (!data) return <Loading>Loading settings</Loading>;

  return (
    <form onSubmit={save} noValidate className="max-w-3xl space-y-8">
      <h1 className="font-display text-3xl">Settings</h1>
      <ErrorBox>{error}</ErrorBox>
      {notice && <p role="status" className="text-leaf">{notice}</p>}

      <section className="space-y-4" aria-labelledby="s-contact">
        <h2 id="s-contact" className="font-display text-xl">Contact details</h2>
        <p className="text-sm text-slate">Shown on the store. Leave a field blank to hide it.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {CONTACT.map(([k, l]) => (
            <Field key={k} label={l} error={fields[k] || fields[`contact.${k}`]}>
              {(p) => <input {...p} value={data.contact[k]} onChange={(e) => setContact(k, e.target.value)} className={inputCls} />}
            </Field>
          ))}
        </div>
      </section>

      <section className="space-y-4" aria-labelledby="s-faq">
        <h2 id="s-faq" className="font-display text-xl">Questions and answers</h2>
        <p className="text-sm text-slate">The help page stays empty until you add entries here.</p>
        {data.faq.length === 0 && <p className="text-slate">No entries yet.</p>}
        <ul className="space-y-4">
          {data.faq.map((x, i) => (
            <li key={i} className="space-y-3 border border-line p-3">
              <Field label={`Question ${i + 1}`}>{(p) => <input {...p} value={x.q} onChange={(e) => setFaq(i, 'q', e.target.value)} className={inputCls} />}</Field>
              <Field label={`Answer ${i + 1}`}>{(p) => <textarea {...p} rows={3} value={x.a} onChange={(e) => setFaq(i, 'a', e.target.value)} className={inputCls} />}</Field>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnSecondary} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move question ${i + 1} up`}><ArrowUp size={18} aria-hidden="true" />Up</button>
                <button type="button" className={btnSecondary} disabled={i === data.faq.length - 1} onClick={() => move(i, 1)} aria-label={`Move question ${i + 1} down`}><ArrowDown size={18} aria-hidden="true" />Down</button>
                <button type="button" className={btnSecondary} onClick={() => setData((d) => ({ ...d, faq: d.faq.filter((_, j) => j !== i) }))} aria-label={`Remove question ${i + 1}`}><X size={18} aria-hidden="true" />Remove</button>
              </div>
            </li>
          ))}
        </ul>
        <button type="button" className={btnSecondary} onClick={() => setData((d) => ({ ...d, faq: [...d.faq, { q: '', a: '' }] }))}>
          <Plus size={18} aria-hidden="true" />Add question
        </button>
      </section>

      <div className="border-t border-line pt-4">
        <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Saving' : 'Save settings'}</button>
      </div>
    </form>
  );
}
