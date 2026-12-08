import { useAuth } from '../auth.jsx';

export default function Dashboard() {
  const { user } = useAuth();

  return (
    <section className="card">
      <p className="eyebrow">Session active</p>
      <h1>Welcome, {user.fullName}</h1>
      <dl className="facts">
        <div><dt>Email</dt><dd>{user.email}</dd></div>
        <div><dt>Role</dt><dd><span className="chip">{user.role}</span></dd></div>
      </dl>
      <p className="eyebrow">Permissions</p>
      <div className="chips">
        {user.permissions.length === 0 && <span className="muted-s">None assigned. Ask an admin for access.</span>}
        {user.permissions.map((p) => <span className="chip" key={p}>{p}</span>)}
      </div>
    </section>
  );
}
