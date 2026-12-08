import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Shell from '../components/Shell.jsx';
import { api } from '../api.js';

// Mirrors the server's password rules so users get instant feedback (the server still enforces them).
const rules = [
  { label: '10+ characters', test: (p) => p.length >= 10 },
  { label: 'Lowercase letter', test: (p) => /[a-z]/.test(p) },
  { label: 'Uppercase letter', test: (p) => /[A-Z]/.test(p) },
  { label: 'Number', test: (p) => /[0-9]/.test(p) },
  { label: 'Symbol', test: (p) => /[^A-Za-z0-9]/.test(p) },
];

export default function Register() {
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [fields, setFields] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setFields({});
    setBusy(true);
    try {
      await api.register(form);
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err.message);
      setFields(err.fields || {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title="Request Access"
      subtitle="Create an employee account."
      footer={<>Already registered? <Link to="/login">Sign in</Link></>}
    >
      <form onSubmit={onSubmit} noValidate>
        <label>
          Full name
          <input value={form.fullName} onChange={set('fullName')} autoComplete="name" required />
          {fields.fullName && <span className="field-error">{fields.fullName}</span>}
        </label>
        <label>
          Email
          <input type="email" value={form.email} onChange={set('email')} autoComplete="email" required />
          {fields.email && <span className="field-error">{fields.email}</span>}
        </label>
        <label>
          Password
          <input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" required />
          {fields.password && <span className="field-error">{fields.password}</span>}
        </label>
        <ul className="rules">
          {rules.map((r) => (
            <li key={r.label} className={r.test(form.password) ? 'ok' : ''}>{r.label}</li>
          ))}
        </ul>
        {error && !Object.keys(fields).length && <div className="alert" role="alert">{error}</div>}
        <button className="btn" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
    </Shell>
  );
}
