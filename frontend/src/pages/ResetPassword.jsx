import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Shell from '../components/Shell.jsx';
import { api } from '../api.js';

const rules = [
  { label: '10+ characters', test: (p) => p.length >= 10 },
  { label: 'Lowercase letter', test: (p) => /[a-z]/.test(p) },
  { label: 'Uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { label: 'Number', test: (p) => /[0-9]/.test(p) },
  { label: 'Symbol', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export default function ResetPassword() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [token] = useState(() => params.get('token') || '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  // Remove the secret token from the address bar and browser history right away.
  useEffect(() => {
    if (token) navigate('/reset-password', { replace: true });
  }, [token, navigate]);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (err) {
      setError(err.fields?.newPassword || err.fields?.token || err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!token && !done) {
    return (
      <Shell title="Link not valid" footer={<Link to="/forgot-password">Request a new link</Link>}>
        <div className="alert" role="alert">This reset link is missing or incomplete. Request a new one.</div>
      </Shell>
    );
  }

  if (done) {
    return (
      <Shell title="Password updated" footer={<Link to="/login">Go to sign in</Link>}>
        <div className="notice" role="status">Your password has been changed and all other sessions were signed out.</div>
      </Shell>
    );
  }

  return (
    <Shell title="Choose a new password" subtitle="Pick something strong you haven't used before.">
      <form onSubmit={onSubmit} noValidate>
        <label>
          New password
          <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <ul className="rules">
          {rules.map((r) => <li key={r.label} className={r.test(password) ? 'ok' : ''}>{r.label}</li>)}
        </ul>
        {error && <div className="alert" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Set new password'}</button>
        <div className="auth-footer"><Link to="/forgot-password">Need a new link?</Link></div>
      </form>
    </Shell>
  );
}
