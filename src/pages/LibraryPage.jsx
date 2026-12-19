import AssetLibrary from '../panels/AssetLibrary.jsx';
export default function LibraryPage() {
  return (
    <div className="listing full">
      <div className="listing-head"><div><h1>Bibliothèque</h1><p className="muted">Personnages, décors, produits, styles : importe-les une fois et réutilise-les dans tous tes canevas.</p></div></div>
      <AssetLibrary />
    </div>
  );
}
