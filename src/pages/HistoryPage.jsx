import HistoryPanel from '../panels/HistoryPanel.jsx';
export default function HistoryPage() {
  return (
    <div className="listing full">
      <div className="listing-head"><div><h1>Historique</h1><p className="muted">Toutes tes générations, avec leur prompt, leur modèle et leur coût estimé.</p></div></div>
      <HistoryPanel />
    </div>
  );
}
