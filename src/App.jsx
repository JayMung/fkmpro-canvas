import { useEffect } from 'react';
import { useRoute } from './router.js';
import { useApp, loadCatalog, loadSettings, setState } from './store.js';
import { API } from './api.js';
import { Toasts, DialogHost } from './ui.jsx';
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
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => {
    API.session().then((s) => setState({ session: s })).catch((e) => setState({ catalogError: e.message }));
    loadCatalog();
    loadSettings();
  }, []);

  let page;
  if (route.name === 'canvas') page = <CanvasPage key={route.id} id={route.id} query={route.query} />;
  else {
    const P = { create: CreatePage, canvases: CanvasesPage, history: HistoryPage, library: LibraryPage, settings: SettingsPage, guide: GuidePage }[route.name] || CreatePage;
    page = <Shell route={route}><P route={route} /></Shell>;
  }
  return (<>{page}<AgentPanel /><Toasts /><DialogHost /></>);
}
