import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAdmin } from './ctx.jsx';
import { ErrorBox, Field, btnPrimary, inputCls } from './ui.jsx';

export default function Login() {
  const { session, call, refresh } = useAdmin();
  const nav = useNavigate();
  const loc = useLocation();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(loc.state?.expired ? 'Your session ended. Log in again.' : '');

  if (session.authenticated) return <Navigate to="/admin" replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await call('/admin/login', { method: 'POST', body: { password } });
      await refresh();
      nav(loc.state?.from?.startsWith('/admin') ? loc.state.from : '/admin', { replace: true });
    } catch (err) {
      setError(err.status === 401 ? 'That password is not right.' : err.message || 'Could not log in.');
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto max-w-sm px-4 py-16">
      <h1 className="font-display text-3xl">Admin log in</h1>
      {!session.configured ? (
        <p role="alert" className="mt-6 text-ink">
          No admin password is set yet. Run <code className="rounded bg-glass px-1">npm run admin:password</code> in the project folder, then reload this page.
        </p>
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-4">
          <Field label="Password">
            {(p) => (
              <input {...p} type="password" autoComplete="current-password" required autoFocus
                value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
            )}
          </Field>
          <ErrorBox>{error}</ErrorBox>
          <button type="submit" disabled={busy || !password} className={`${btnPrimary} w-full`}>
            {busy ? 'Logging in' : 'Log in'}
          </button>
        </form>
      )}
    </main>
  );
}
