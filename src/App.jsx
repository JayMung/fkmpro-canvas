import { useEffect } from 'react';
import { useRoute } from './router.js';
import { useApp, loadCatalog, loadSettings, setState } from './store.js';
import { API, clearSession } from './api.js';
import { authStatus, getAuthSession, signOutAuth } from './auth.js';
import { Toasts, DialogHost, Spinner } from './ui.jsx';
import AuthPage from './pages/AuthPage.jsx';
import Shell from './shell/Shell.jsx';
import CreatePage from './pages/CreatePage.jsx';
import CanvasesPage from './pages/CanvasesPage.jsx';
import HistoryPage from './pages/HistoryPage.jsx';
import LibraryPage from './pages/LibraryPage.jsx';
import SettingsPage from './pages/SettingsPage.jsx';
import GuidePage from './pages/GuidePage.jsx';
import CanvasPage from './canvas/CanvasPage.jsx';
import AgentPanel from './agent/AgentPanel.jsx';

export default function App() {
  const route = useRoute();
  const theme = useApp('theme');
  const auth = useApp('auth');
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);

  const loadData = () => {
    API.session().then((s) => setState({ session: s })).catch((e) => { if (e?.status !== 401) setState({ catalogError: e.message }); });
    loadCatalog();
    loadSettings();
  };
  const setUser = (user) => setState({ auth: { loading: false, enabled: true, user } });
  const resetAppState = () => { clearSession(); setState({ session: null, settings: null, catalog: null, catalogError: null, balance: null }); };

  useEffect(() => {
    let alive = true;
    (async () => {
      const st = await authStatus();
      if (!alive) return;
      if (!st?.enabled) {
        setState({ auth: { loading: false, enabled: false, user: null } });
        loadData();
        return;
      }
      const sess = await getAuthSession();
      if (!alive) return;
      const user = sess?.user || null;
      setState({ auth: { loading: false, enabled: true, user } });
      if (user) loadData();
    })();
    const onUnauthorized = () => { resetAppState(); setState({ auth: { loading: false, enabled: true, user: null } }); };
    const onLogout = async () => {
      await signOutAuth();
      resetAppState();
      setState({ auth: { loading: false, enabled: true, user: null }, dirtyPage: null, agentOpen: false });
    };
    window.addEventListener('videowise:unauthorized', onUnauthorized);
    window.addEventListener('videowise:logout', onLogout);
    return () => {
      alive = false;
      window.removeEventListener('videowise:unauthorized', onUnauthorized);
      window.removeEventListener('videowise:logout', onLogout);
    };
  }, []);

  if (auth?.loading) return <div className="center full-h"><Spinner size={26} /></div>;
  if (auth?.enabled && !auth?.user) {
    const onAuthed = (user) => {
      if (location.search) history.replaceState(null, '', location.pathname + location.hash);
      clearSession();
      resetAppState();
      setUser(user);
      loadData();
    };
    return (<><AuthPage onAuthed={onAuthed} /><Toasts /><DialogHost /></>);
  }

  let page;
  if (route.name === 'canvas') page = <CanvasPage key={route.id} id={route.id} query={route.query} />;
  else {
    const P = { create: CreatePage, canvases: CanvasesPage, history: HistoryPage, library: LibraryPage, settings: SettingsPage, guide: GuidePage }[route.name] || CreatePage;
    page = <Shell route={route}><P route={route} /></Shell>;
  }
  return (<>{page}<AgentPanel /><Toasts /><DialogHost /></>);
}
