import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Pager from '../components/Pager.jsx';
import { fmtDate } from '../utils.js';

export default function Users() {
  const { user: me } = useAuth();
  const canWrite = me.permissions.includes('users:write');
  const canAssign = me.permissions.includes('roles:assign');

  const [data, setData] = useState({ users: [], total: 0, page: 1, pageSize: 20 });
  const [roles, setRoles] = useState([]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api.users({ search: query, page }));
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [query, page]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { api.roles().then((r) => setRoles(r.roles)).catch(() => {}); }, []);

  // Debounce search so we don't hit the API on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setQuery(search.trim()); }, 300);
    return () => clearTimeout(t);
  }, [search]);

  async function act(fn) {
    setError('');
    try { await fn(); await load(); } catch (err) { setError(err.message); }
  }

  return (
    <section className="card wide">
      <div className="row-between">
        <div>
          <p className="eyebrow">Directory</p>
          <h1>Users</h1>
        </div>
        <input className="search" placeholder="Search name or email…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
      </div>

      {error && <div className="alert" role="alert">{error}</div>}

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>User</th><th>Role</th><th>Status</th><th>Joined</th>{canWrite && <th />}</tr>
          </thead>
          <tbody>
            {data.users.map((u) => (
              <tr key={u.id}>
                <td>
                  <div>{u.fullName}</div>
                  <div className="muted-s">{u.email}</div>
                </td>
                <td>
                  {canAssign && u.id !== me.id ? (
                    <select value={u.role} onChange={(e) => act(() => api.setRole(u.id, e.target.value))} aria-label={`Role for ${u.email}`}>
                      {roles.map((r) => <option key={r.id} value={r.name}>{r.name}</option>)}
                    </select>
                  ) : (
                    <span className="chip">{u.role}</span>
                  )}
                </td>
                <td>
                  {u.locked && <span className="tag warn">locked</span>}{' '}
                  <span className={`tag ${u.isActive ? 'good' : 'bad'}`}>{u.isActive ? 'active' : 'disabled'}</span>
                </td>
                <td className="muted-s">{fmtDate(u.createdAt)}</td>
                {canWrite && (
                  <td className="actions">
                    {u.locked && <button className="btn ghost sm" onClick={() => act(() => api.unlock(u.id))}>Unlock</button>}
                    {u.id !== me.id && (
                      <button
                        className="btn ghost sm"
                        onClick={() => act(() => api.setStatus(u.id, !u.isActive))}
                      >
                        {u.isActive ? 'Disable' : 'Enable'}
                      </button>
                    )}
                  </td>
                )}
              </tr>
            ))}
            {!loading && data.users.length === 0 && (
              <tr><td colSpan={5} className="muted-s">No users found.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <Pager page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />
    </section>
  );
}
