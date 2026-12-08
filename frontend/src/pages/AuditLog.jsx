import { useEffect, useState } from 'react';
import { api } from '../api.js';
import Pager from '../components/Pager.jsx';
import { fmtDate } from '../utils.js';

const FILTERS = [
  { label: 'All', value: '' },
  { label: 'Registrations', value: 'user.register' },
  { label: 'Role changes', value: 'user.role_changed' },
  { label: 'Disabled', value: 'user.disabled' },
  { label: 'Locked', value: 'user.locked' },
  { label: 'Security', value: 'token.' },
];

function describe(e) {
  const m = e.metadata || {};
  if (e.action === 'user.role_changed') return `${m.email}: ${m.from} → ${m.to}`;
  if (m.email) return m.email;
  return e.targetId ? `${e.targetType} ${String(e.targetId).slice(0, 8)}…` : '';
}

export default function AuditLog() {
  const [data, setData] = useState({ entries: [], total: 0, page: 1, pageSize: 25 });
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.auditLogs({ page, action }).then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
  }, [page, action]);

  return (
    <section className="card wide">
      <p className="eyebrow">Compliance</p>
      <h1>Audit log</h1>
      <p className="muted">Every sensitive action, who did it and when.</p>

      <div className="filters">
        {FILTERS.map((f) => (
          <button key={f.label} className={`pill ${action === f.value ? 'on' : ''}`} onClick={() => { setPage(1); setAction(f.value); }}>
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="table-wrap">
        <table>
          <thead><tr><th>When</th><th>Action</th><th>Actor</th><th>Details</th><th>IP</th></tr></thead>
          <tbody>
            {data.entries.map((e) => (
              <tr key={e.id}>
                <td className="muted-s nowrap">{fmtDate(e.createdAt)}</td>
                <td><span className="chip">{e.action}</span></td>
                <td>{e.actor || <span className="muted-s">system</span>}</td>
                <td className="muted-s">{describe(e)}</td>
                <td className="muted-s">{e.ip || '-'}</td>
              </tr>
            ))}
            {data.entries.length === 0 && <tr><td colSpan={5} className="muted-s">Nothing recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>

      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
    </section>
  );
}
