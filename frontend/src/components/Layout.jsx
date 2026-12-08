import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../auth.jsx';

// App shell: top bar + permission-aware navigation. Hiding links is only for convenience;
// the server enforces every permission on its own.
export default function Layout() {
  const { user, logout } = useAuth();
  const can = (p) => user.permissions.includes(p);

  return (
    <div className="dash">
      <div className="grid-bg" aria-hidden="true" />
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand-name">SENTINEL</span>
        </div>
        <nav className="nav" aria-label="Main">
          <NavLink to="/" end>Overview</NavLink>
          {can('users:read') && <NavLink to="/users">Users</NavLink>}
          {can('audit:read') && <NavLink to="/audit">Audit log</NavLink>}
          {can('audit:read') && <NavLink to="/logins">Logins</NavLink>}
          <NavLink to="/account">Account</NavLink>
        </nav>
        <div className="who">
          <span className="chip">{user.role}</span>
          <button className="btn ghost" onClick={logout}>Sign out</button>
        </div>
      </header>
      <main className="dash-main">
        <Outlet />
      </main>
    </div>
  );
}
