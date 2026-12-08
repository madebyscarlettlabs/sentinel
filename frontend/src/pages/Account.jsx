import { useEffect, useState } from 'react';
import { api, setAccessToken } from '../api.js';
import { useAuth } from '../auth.jsx';
import { fmtDate, shortAgent } from '../utils.js';

const rules = [
  { label: '10+ characters', test: (p) => p.length >= 10 },
  { label: 'Lowercase letter', test: (p) => /[a-z]/.test(p) },
  { label: 'Uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { label: 'Number', test: (p) => /[0-9]/.test(p) },
  { label: 'Symbol', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export default function Account() {
  const { logout } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const [logins, setLogins] = useState([]);

  useEffect(() => { api.myLogins().then((d) => setLogins(d.entries)).catch(() => {}); }, []);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    try {
      await api.changePassword(form);
      // The server signed out every session, so clear local state and return to login.
      setAccessToken(null);
      await logout();
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="card">
        <p className="eyebrow">Security</p>
        <h1>Change password</h1>
        <p className="muted">You'll be signed out on all devices afterwards.</p>
        <form onSubmit={onSubmit} noValidate>
          <label>
            Current password
            <input type="password" autoComplete="current-password" value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} required />
            {fields.currentPassword && <span className="field-error">{fields.currentPassword}</span>}
          </label>
          <label>
            New password
            <input type="password" autoComplete="new-password" value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} required />
            {fields.newPassword && <span className="field-error">{fields.newPassword}</span>}
          </label>
          <ul className="rules">
            {rules.map((r) => <li key={r.label} className={r.test(form.newPassword) ? 'ok' : ''}>{r.label}</li>)}
          </ul>
          {error && !Object.keys(fields).length && <div className="alert" role="alert">{error}</div>}
          <button className="btn" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
        </form>
      </section>

      <section className="card spaced">
        <p className="eyebrow">Activity</p>
        <h1>Your recent sign-ins</h1>
        <p className="muted">If you see something you don't recognise, change your password.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>When</th><th>Result</th><th>Device</th><th>IP</th></tr></thead>
            <tbody>
              {logins.map((l) => (
                <tr key={l.id}>
                  <td className="muted-s nowrap">{fmtDate(l.createdAt)}</td>
                  <td><span className={`tag ${l.success ? 'good' : 'bad'}`}>{l.success ? 'success' : 'failed'}</span></td>
                  <td className="muted-s">{shortAgent(l.userAgent)}</td>
                  <td className="muted-s">{l.ip || '-'}</td>
                </tr>
              ))}
              {logins.length === 0 && <tr><td colSpan={4} className="muted-s">No activity yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
