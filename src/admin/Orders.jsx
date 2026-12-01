import { useEffect, useRef, useState } from 'react';
import { ORDER_STATUSES } from '../../shared/constants.js';
import { php, sizeLabel } from '../lib/format.js';
import { useAdmin } from './ctx.jsx';
import { ErrorBox, Loading, btnSecondary, inputCls } from './ui.jsx';

const label = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const when = (t) => {
  const d = new Date(t);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
};

export default function Orders() {
  const { call } = useAdmin();
  const [status, setStatus] = useState('');
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [rowErr, setRowErr] = useState({});
  const [busy, setBusy] = useState({});
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const load = async () => {
    setError(''); setOrders(null);
    try {
      const d = await call(`/admin/orders${status ? `?status=${encodeURIComponent(status)}` : ''}`);
      if (alive.current) setOrders(d.orders);
    } catch (e) {
      if (e.status !== 401 && alive.current) setError(e.message || 'Could not load orders.');
    }
  };
  useEffect(() => { load(); }, [status]); // eslint-disable-line

  const change = async (o, next) => {
    setRowErr((r) => ({ ...r, [o.id]: '' }));
    setBusy((b) => ({ ...b, [o.id]: true }));
    try {
      await call(`/admin/orders/${o.id}`, { method: 'PATCH', body: { status: next } });
      if (!alive.current) return;
      setOrders((list) => {
        const upd = list.map((x) => (x.id === o.id ? { ...x, status: next } : x));
        return status && next !== status ? upd.filter((x) => x.id !== o.id) : upd;
      });
    } catch (e) {
      if (alive.current) setRowErr((r) => ({ ...r, [o.id]: e.message || 'Could not change the status.' }));
    } finally {
      if (alive.current) setBusy((b) => ({ ...b, [o.id]: false }));
    }
  };

  return (
    <div>
      <h1 className="font-display text-3xl">Orders</h1>
      <div className="mt-4 max-w-xs">
        <label htmlFor="ostatus" className="mb-1 block text-sm font-medium">Status</label>
        <select id="ostatus" value={status} onChange={(e) => setStatus(e.target.value)} className={inputCls}>
          <option value="">All orders</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
        </select>
      </div>

      {error && (
        <div className="mt-6 space-y-3">
          <ErrorBox>{error}</ErrorBox>
          <button type="button" className={btnSecondary} onClick={load}>Try again</button>
        </div>
      )}
      {!orders && !error && <Loading>Loading orders</Loading>}
      {orders && orders.length === 0 && (
        <p className="mt-8 text-slate">{status ? `No ${status} orders.` : 'No orders yet.'}</p>
      )}

      <ul className="mt-6 space-y-6">
        {orders?.map((o) => {
          const sid = `status-${o.id}`;
          return (
            <li key={o.id} className="min-w-0 border border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="break-all font-display text-xl">{o.reference}</h2>
                  <p className="text-sm text-slate">{when(o.createdAt)}</p>
                </div>
                <div>
                  <label htmlFor={sid} className="mb-1 block text-sm font-medium">Order status</label>
                  <select id={sid} value={o.status} disabled={busy[o.id]} onChange={(e) => change(o, e.target.value)} className={inputCls}>
                    {ORDER_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
                  </select>
                </div>
              </div>
              {rowErr[o.id] && <p role="alert" className="mt-2 text-sm text-danger">{rowErr[o.id]}</p>}

              <dl className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
                <dt className="text-slate">Name</dt><dd className="break-words">{o.name}</dd>
                <dt className="text-slate">Mobile</dt>
                <dd><a href={`tel:${o.mobile}`} className="inline-flex min-h-11 items-center text-leaf underline underline-offset-4">{o.mobile}</a></dd>
                {o.email && (<><dt className="text-slate">Email</dt><dd className="break-all"><a href={`mailto:${o.email}`} className="text-leaf underline underline-offset-4">{o.email}</a></dd></>)}
                <dt className="text-slate">Method</dt><dd>{o.method === 'delivery' ? 'Delivery' : 'Meetup'}</dd>
                {o.method === 'delivery' && o.address && (<><dt className="text-slate">Address</dt><dd className="whitespace-pre-wrap break-words">{o.address}</dd></>)}
                {o.method === 'meetup' && o.meetupPlace && (<><dt className="text-slate">Meetup place</dt><dd className="break-words">{o.meetupPlace}</dd></>)}
                {o.note && (<><dt className="text-slate">Note</dt><dd className="whitespace-pre-wrap break-words">{o.note}</dd></>)}
              </dl>

              <ul className="mt-4 divide-y divide-line border-y border-line text-sm">
                {o.items.map((it, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-4 py-2">
                    <span className="min-w-0 break-words">{it.qty} x {it.brand} {it.name}, {sizeLabel(it.size, it.cap)}</span>
                    <span>{php(it.price * it.qty)}</span>
                  </li>
                ))}
              </ul>
              {o.discount > 0 && (
                <>
                  <p className="mt-3 text-right text-sm">Subtotal {php(o.subtotal)}</p>
                  <p className="text-right text-sm">Third one half price, <span className="sr-only">minus </span>-{php(o.discount)}</p>
                </>
              )}
              <p className="mt-3 text-right font-display text-lg">Total {php(o.total)}</p>
              <p className="text-right text-sm text-slate">Shipping is quoted separately.</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
