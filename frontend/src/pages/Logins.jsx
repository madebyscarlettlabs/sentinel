import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Pager from '../components/Pager.jsx';
import { fmtDate, shortAgent } from '../utils.js';

const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Successful', value: 'true' },
  { label: 'Failed', value: 'false' },
];

const REASONS = {
  bad_password: 'Wrong password',
  unknown_email: 'Unknown email',
  locked: 'Account locked',
  disabled: 'Account disabled',
};

export default function Logins() {
  const [data, setData] = useState({ entries: [], total: 0, page: 1, pageSize: 25 });
  const [page, setPage] = useState(1);
  const [success, setSuccess] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.loginLogs({ page, success }).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  }, [page, success]);

  return (
    <section className="card wide">
      <p className="eyebrow">Security</p>
      <h1>Login history</h1>
      <p className="muted">Every sign-in attempt, including failures. Repeated failures on one email can signal an attack.</p>

      <div className="filters">
        {FILTERS.map((f) => (
          <button key={f.label} className={`pill ${success === f.value ? 'on' : ''}`} onClick={() => { setPage(1); setSuccess(f.value); }}>
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="table-wrap">
        <table>
          <thead><tr><th>When</th><th>Email</th><th>Result</th><th>Device</th><th>IP</th></tr></thead>
          <tbody>
            {data.entries.map((e) => (
              <tr key={e.id}>
                <td className="muted-s nowrap">{fmtDate(e.createdAt)}</td>
                <td>{e.email}</td>
                <td>
                  <span className={`tag ${e.success ? 'good' : 'bad'}`}>{e.success ? 'success' : (REASONS[e.reason] || 'failed')}</span>
                </td>
                <td className="muted-s">{shortAgent(e.userAgent)}</td>
                <td className="muted-s">{e.ip || '-'}</td>
              </tr>
            ))}
            {data.entries.length === 0 && <tr><td colSpan={5} className="muted-s">No login activity yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
    </section>
  );
}
