// Client Better Auth (mêmes origines, cookies de session HttpOnly envoyés automatiquement par le navigateur).
async function parse(r) {
  const ct = r.headers.get('content-type') || '';
  const data = ct.includes('json') ? await r.json().catch(() => null) : await r.text().catch(() => null);
  if (!r.ok) {
    const msg = data?.message || data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || (typeof data === 'string' && data) || `Erreur ${r.status}`;
    const e = new Error(msg);
    e.status = r.status;
    e.code = data?.code || data?.error?.code || '';
    throw e;
  }
  return data;
}
const post = (path, body) => fetch(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), cache: 'no-store',
}).then(parse);

export const authStatus = () => fetch('/api/auth/status', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : { enabled: false })).catch(() => ({ enabled: false }));
export const getAuthSession = async () => {
  try {
    const r = await fetch('/api/auth/get-session', { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
};
export const signInEmail = (email, password) => post('/api/auth/sign-in/email', { email, password });
export const signUpEmail = (name, email, password) => post('/api/auth/sign-up/email', { name, email, password, callbackURL: `${location.origin}/` });
export const signOutAuth = () => post('/api/auth/sign-out', {}).catch(() => null);
export const requestPasswordReset = (email) => post('/api/auth/request-password-reset', { email, redirectTo: `${location.origin}/` });
export const resetPassword = (token, newPassword) => post('/api/auth/reset-password', { token, newPassword });
export const sendVerificationEmail = (email) => post('/api/auth/send-verification-email', { email, callbackURL: `${location.origin}/` });
