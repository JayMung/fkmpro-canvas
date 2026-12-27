// Current account + logout (shown when Better Auth is enabled).
import { UserRound, LogOut } from 'lucide-react';
import { useApp } from '../store.js';

export default function AuthMenu() {
  const auth = useApp('auth');
  if (!auth?.enabled || !auth?.user) return null;
  const label = auth.user.name || auth.user.email;
  return (
    <div className="auth-menu" title={auth.user.email}>
      <span className="auth-user"><UserRound size={14} /><span className="ellipsis">{label}</span></span>
      <button type="button" className="icon-btn small" onClick={() => window.dispatchEvent(new Event('videowise:logout'))} aria-label="Se déconnecter" data-tip="Se déconnecter" data-tip-pos="bottom"><LogOut size={15} /></button>
    </div>
  );
}
