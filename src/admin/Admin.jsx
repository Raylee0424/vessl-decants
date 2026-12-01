import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { AdminCtx, GuardedLink, useAdmin, useConfirmLeave } from './ctx.jsx';
import { Loading } from './ui.jsx';
import Login from './Login.jsx';
import FragranceList from './FragranceList.jsx';
import FragranceForm from './FragranceForm.jsx';
import Orders from './Orders.jsx';
import Settings from './Settings.jsx';

function useNoindex() {
  useEffect(() => {
    const m = document.createElement('meta');
    m.name = 'robots';
    m.content = 'noindex';
    document.head.appendChild(m);
    return () => m.remove();
  }, []);
}

function Shell() {
  useNoindex();
  const navigate = useNavigate();
  const dirtyRef = useRef(false);
  const [session, setSession] = useState(null);
  const [sessionError, setSessionError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const s = await api('/admin/session');
      setSession({ authenticated: !!s.authenticated, configured: !!s.configured });
      setSessionError('');
    } catch (e) {
      setSessionError(e.message || 'Could not reach the server.');
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const call = useCallback(async (path, opts) => {
    try {
      return await api(path, opts);
    } catch (e) {
      if (e.status === 401) {
        dirtyRef.current = false;
        setSession((s) => ({ configured: true, ...s, authenticated: false }));
        navigate('/admin/login', { replace: true, state: { expired: true } });
      }
      throw e;
    }
  }, [navigate]);

  const value = useMemo(
    () => ({ session, setSession, refresh, call, dirtyRef }),
    [session, refresh, call],
  );

  if (sessionError) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <p role="alert" className="text-danger">{sessionError}</p>
        <button type="button" onClick={refresh} className="mt-4 min-h-11 rounded border border-line bg-white px-4">
          Try again
        </button>
      </main>
    );
  }
  if (!session) return <main className="mx-auto max-w-md px-4"><Loading /></main>;
  return <AdminCtx.Provider value={value}><Outlet /></AdminCtx.Provider>;
}

function Guard() {
  const { session } = useAdmin();
  const loc = useLocation();
  if (!session.authenticated) {
    return <Navigate to="/admin/login" replace state={{ from: loc.pathname }} />;
  }
  return <Layout />;
}

const navCls = (active) =>
  `inline-flex min-h-11 items-center px-3 rounded ${active ? 'bg-glass font-medium text-ink' : 'text-slate'}`;

function Layout() {
  const { call, setSession, dirtyRef } = useAdmin();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const ok = useConfirmLeave();
  const [err, setErr] = useState('');

  const logout = async () => {
    if (!ok()) return;
    try {
      await call('/admin/logout', { method: 'POST' });
    } catch (e) {
      if (e.status !== 401) { setErr(e.message || 'Could not log out.'); return; }
    }
    dirtyRef.current = false;
    setSession((s) => ({ ...s, authenticated: false }));
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-white text-ink">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-2 px-4 py-2">
          <span className="mr-3 font-display text-lg">Vessl admin</span>
          <nav aria-label="Admin" className="flex flex-1 flex-wrap items-center gap-1">
            <GuardedLink to="/admin" className={navCls(pathname === '/admin' || pathname.startsWith('/admin/fragrances'))}>Fragrances</GuardedLink>
            <GuardedLink to="/admin/orders" className={navCls(pathname.startsWith('/admin/orders'))}>Orders</GuardedLink>
            <GuardedLink to="/admin/settings" className={navCls(pathname.startsWith('/admin/settings'))}>Settings</GuardedLink>
            <GuardedLink to="/" className={navCls(false)}>View store</GuardedLink>
            <button type="button" onClick={logout} className={`${navCls(false)} sm:ml-auto`}>Log out</button>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6">
        {err && <p role="alert" className="mb-4 text-danger">{err}</p>}
        <Outlet />
      </main>
    </div>
  );
}

export default function Admin() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route path="login" element={<Login />} />
        <Route element={<Guard />}>
          <Route index element={<FragranceList />} />
          <Route path="fragrances/new" element={<FragranceForm />} />
          <Route path="fragrances/:id" element={<FragranceForm />} />
          <Route path="orders" element={<Orders />} />
          <Route path="settings" element={<Settings />} />
        </Route>
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
