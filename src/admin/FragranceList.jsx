import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useAdmin, GuardedLink } from './ctx.jsx';
import { php } from '../lib/format.js';
import { ErrorBox, Loading, Switch, btnPrimary, btnSecondary, inputCls } from './ui.jsx';

const SIZES = [2, 5, 10];

function missingFor(f) {
  const m = [];
  if (!f.image) m.push('an image');
  if (!SIZES.some((s) => f.prices?.[s])) m.push('at least one price');
  return m;
}

export default function FragranceList() {
  const { call } = useAdmin();
  const [items, setItems] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [q, setQ] = useState('');
  const [rowErr, setRowErr] = useState({});
  const [busy, setBusy] = useState({});
  const alive = useRef(true);

  const load = async () => {
    setLoadError('');
    try {
      const d = await call('/admin/fragrances');
      if (alive.current) setItems(d.fragrances);
    } catch (e) {
      if (e.status !== 401 && alive.current) setLoadError(e.message || 'Could not load fragrances.');
    }
  };
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false; }; }, []); // eslint-disable-line

  const toggle = async (f, key, value) => {
    const prev = f[key];
    const k = `${f.id}:${key}`;
    setRowErr((e) => ({ ...e, [f.id]: '' }));
    setBusy((b) => ({ ...b, [k]: true }));
    setItems((list) => list.map((x) => (x.id === f.id ? { ...x, [key]: value } : x)));
    try {
      const d = await call(`/admin/fragrances/${f.id}`, { method: 'PATCH', body: { [key]: value } });
      if (alive.current && d?.fragrance) setItems((list) => list.map((x) => (x.id === f.id ? { ...x, ...d.fragrance } : x)));
    } catch (e) {
      if (!alive.current) return;
      setItems((list) => list.map((x) => (x.id === f.id ? { ...x, [key]: prev } : x)));
      const label = { inStock: 'stock', published: 'published', featured: 'featured' }[key];
      let msg;
      if (key === 'published' && value) {
        const miss = missingFor(f);
        msg = `${f.brand} ${f.name} was not published${miss.length ? `. It still needs ${miss.join(' and ')}` : ''}.${e.message ? ` ${e.message}` : ''}`;
      } else {
        msg = `Could not change ${label} for ${f.brand} ${f.name}. ${e.message || ''}`.trim();
      }
      setRowErr((r) => ({ ...r, [f.id]: msg }));
    } finally {
      if (alive.current) setBusy((b) => ({ ...b, [k]: false }));
    }
  };

  const shown = useMemo(() => {
    if (!items) return [];
    const t = q.trim().toLowerCase();
    return t ? items.filter((f) => `${f.brand} ${f.name}`.toLowerCase().includes(t)) : items;
  }, [items, q]);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl">Fragrances</h1>
        <GuardedLink to="/admin/fragrances/new" className={btnPrimary}><Plus size={18} aria-hidden="true" />Add fragrance</GuardedLink>
      </div>

      {loadError && (
        <div className="mt-6 space-y-3">
          <ErrorBox>{loadError}</ErrorBox>
          <button type="button" onClick={load} className={btnSecondary}>Try again</button>
        </div>
      )}
      {!items && !loadError && <Loading>Loading fragrances</Loading>}

      {items && items.length === 0 && (
        <div className="mt-10">
          <p className="text-lg">Add your first fragrance.</p>
          <p className="mt-1 text-slate">It stays hidden from the store until you publish it.</p>
        </div>
      )}

      {items && items.length > 0 && (
        <>
          <div className="mt-4 max-w-md">
            <label htmlFor="fsearch" className="mb-1 block text-sm font-medium">Search fragrances</label>
            <input id="fsearch" type="search" value={q} onChange={(e) => setQ(e.target.value)}
              placeholder="Brand or name" className={inputCls} />
          </div>
          {shown.length === 0 && <p className="mt-6 text-slate">No fragrance matches that search.</p>}
          <ul className="mt-4 divide-y divide-line border-y border-line">
            {shown.map((f) => (
              <li key={f.id} className="py-3 md:grid md:grid-cols-[64px_minmax(0,1fr)_auto] md:items-center md:gap-4">
                <div className="flex min-w-0 items-center gap-3 md:contents">
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded bg-glass">
                    {f.image && <img src={f.image} alt="" className="h-full w-full object-cover" />}
                  </div>
                  <div className="min-w-0 md:col-start-2">
                    <GuardedLink to={`/admin/fragrances/${f.id}`} className="block break-words font-medium text-ink underline decoration-line underline-offset-4">
                      {f.brand} {f.name}
                    </GuardedLink>
                    <p className="break-words text-sm text-slate">
                      {SIZES.map((s) => `${s} ml ${f.prices?.[s] ? php(f.prices[s]) : 'not set'}`).join(', ')}
                    </p>
                    {!f.image && <p className="text-sm text-slate">No image yet</p>}
                  </div>
                </div>
                <div className="mt-1 flex flex-wrap gap-x-5 md:col-start-3 md:mt-0">
                  <Switch label="In stock" checked={!!f.inStock} disabled={busy[`${f.id}:inStock`]} onChange={(v) => toggle(f, 'inStock', v)} />
                  <Switch label="Published" checked={!!f.published} disabled={busy[`${f.id}:published`]} onChange={(v) => toggle(f, 'published', v)} />
                  <Switch label="Featured" checked={!!f.featured} disabled={busy[`${f.id}:featured`]} onChange={(v) => toggle(f, 'featured', v)} />
                </div>
                {rowErr[f.id] && <p role="alert" className="mt-1 break-words text-sm text-danger md:col-span-3">{rowErr[f.id]}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
