const BASE = import.meta.env.VITE_API_URL || '/api';

// The access token lives only in memory (not localStorage) so scripts can't easily steal it.
// The refresh token is an httpOnly cookie the browser sends automatically.
let accessToken = null;
let onSessionLost = () => {};
export const setAccessToken = (t) => { accessToken = t; };
export const setSessionLostHandler = (fn) => { onSessionLost = fn; };

// Only one refresh may run at a time. Refresh tokens rotate, so two parallel refreshes
// would look like token theft to the server and sign the user out.
let refreshing = null;
function refreshAccessToken() {
  if (!refreshing) {
    refreshing = fetch(`${BASE}/auth/refresh`, { method: 'POST', credentials: 'include' })
      .then(async (res) => {
        if (!res.ok) throw new Error('refresh failed');
        const data = await res.json();
        accessToken = data.accessToken;
        return data;
      })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

async function request(path, { method = 'GET', body, auth = true } = {}, retried = false) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    credentials: 'include',
    body: body ? JSON.stringify(body) : undefined,
  });

  // Expired access token: refresh once, then retry the original request.
  if (res.status === 401 && auth && !retried) {
    try {
      await refreshAccessToken();
      return request(path, { method, body, auth }, true);
    } catch {
      onSessionLost();
    }
  }

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (!res.ok) {
    const err = new Error((data && data.error) || 'Request failed');
    err.status = res.status;
    err.fields = (data && data.fields) || {};
    throw err;
  }
  return data;
}

const qs = (params) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => { if (v !== '' && v != null) p.set(k, v); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const api = {
  register: (payload) => request('/auth/register', { method: 'POST', body: payload, auth: false }),
  login: (payload) => request('/auth/login', { method: 'POST', body: payload, auth: false }),
  refresh: () => refreshAccessToken(),
  logout: () => request('/auth/logout', { method: 'POST', auth: false }),
  me: () => request('/auth/me'),
  forgotPassword: (email) => request('/auth/forgot-password', { method: 'POST', body: { email }, auth: false }),
  resetPassword: (token, newPassword) => request('/auth/reset-password', { method: 'POST', body: { token, newPassword }, auth: false }),
  changePassword: (payload) => request('/auth/change-password', { method: 'POST', body: payload }),

  users: (params) => request(`/users${qs(params)}`),
  roles: () => request('/users/roles'),
  setStatus: (id, isActive) => request(`/users/${id}/status`, { method: 'PATCH', body: { isActive } }),
  setRole: (id, role) => request(`/users/${id}/role`, { method: 'PATCH', body: { role } }),
  unlock: (id) => request(`/users/${id}/unlock`, { method: 'POST' }),

  auditLogs: (params) => request(`/logs/audit${qs(params)}`),
  loginLogs: (params) => request(`/logs/logins${qs(params)}`),
  myLogins: () => request('/logs/my-logins'),
};
