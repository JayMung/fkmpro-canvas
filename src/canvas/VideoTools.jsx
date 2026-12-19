// « Outils vidéo » of a video node: frames, segments, last seconds, sound, soundtrack (local ffmpeg, free).
// Every result is a NEW file and a new node: the original video is never modified.
import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Scissors, Music, VolumeX, Film, SkipBack, SkipForward, Clock, Layers } from 'lucide-react';
import { Modal, Spinner, Segmented } from '../ui.jsx';
import { API } from '../api.js';
import { toast } from '../store.js';
import { cx } from '../util.js';

const fmt = (s) => { if (!Number.isFinite(s)) return '0:00.0'; const m = Math.floor(s / 60); const r = s - m * 60; return `${m}:${r.toFixed(1).padStart(4, '0')}`; };
const parse = (v) => { const t = String(v).trim().replace(',', '.'); const m = t.match(/^(\d+):(\d+(?:\.\d+)?)$/); return m ? Number(m[1]) * 60 + Number(m[2]) : Number(t); };

// Defined once (not inside VideoTools): recreated at every render, its buttons were replaced while the clip played.
function B({ op, extra = {}, label, title, icon: Icon, disabled, busy, run }) {
  return <button type="button" className="btn ghost small" disabled={!!busy || disabled} onClick={() => run(op, extra, title || label)}>{busy === op + (extra.t ?? '') ? <Spinner size={14} /> : <Icon size={14} />}{label}</button>;
}

export default function VideoTools({ open, onClose, node, output, canvasId, audioChoices, videoChoices, onResult }) {
  const ref = useRef(null);
  const [t, setT] = useState(0); const [dur, setDur] = useState(output?.duration || 0);
  const [start, setStart] = useState(''); const [end, setEnd] = useState(''); const [tail, setTail] = useState(5);
  const [busy, setBusy] = useState(null); const [audioId, setAudioId] = useState(''); const [mix, setMix] = useState(false);
  const [concat, setConcat] = useState([]);
  useEffect(() => { if (open) { setStart(''); setEnd(''); setBusy(null); setAudioId(audioChoices[0]?.id || ''); setConcat([]); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !output) return null;
  const run = async (op, extra, label) => {
    setBusy(op + (extra.t ?? ''));
    try {
      const a = await API.derive({ op, assetId: output.id, canvasId, ...extra });
      onResult(a, { op, label });
      toast(`${label} : nouveau nœud créé`, 'success');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
  };
  const s0 = start === '' ? 0 : parse(start); const s1 = end === '' ? dur : parse(end);
  const segOk = Number.isFinite(s0) && Number.isFinite(s1) && s1 > s0 && s0 >= 0 && (!dur || s1 <= dur + 0.05);
  return (
    <Modal open={open} onClose={onClose} title="Outils vidéo" subtitle={`${node?.data?.title || 'Vidéo'} — chaque résultat devient un nouveau nœud ; l’original n’est jamais modifié`} width={920}>
      <div className="vt">
        <video ref={ref} src={output.url} controls preload="metadata" className="vt-video"
          onLoadedMetadata={(e) => setDur(e.currentTarget.duration || 0)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onSeeked={(e) => setT(e.currentTarget.currentTime)} />
        <div className="vt-time"><Clock size={13} />Instant : <b>{fmt(t)}</b> / {fmt(dur)}</div>
        <div className="vt-sec">
          <h4>Images</h4>
          <div className="row gap8 wrap">
            <B busy={busy} run={run} op="frame" extra={{ t }} label={`Image à ${fmt(t)}`} title={`Image à ${fmt(t)}`} icon={ImageIcon} />
            <B busy={busy} run={run} op="frame" extra={{ t: 'first' }} label="Première image" icon={SkipBack} />
            <B busy={busy} run={run} op="frame" extra={{ t: 'last' }} label="Dernière image" icon={SkipForward} />
          </div>
          <p className="muted tiny">La dernière image sert de « Première image » de la scène suivante quand le modèle n’accepte qu’une image de départ.</p>
        </div>
        <div className="vt-sec">
          <h4>Plage de temps</h4>
          <div className="row gap8 wrap">
            <label className="vt-in">Début <input className="input" value={start} onChange={(e) => setStart(e.target.value)} placeholder="0:00.0" /></label>
            <button type="button" className="btn ghost small" onClick={() => setStart(fmt(t))}>= instant</button>
            <label className="vt-in">Fin <input className="input" value={end} onChange={(e) => setEnd(e.target.value)} placeholder={fmt(dur)} /></label>
            <button type="button" className="btn ghost small" onClick={() => setEnd(fmt(t))}>= instant</button>
            <span className={cx('tiny', segOk ? 'muted' : 'warn-t')}>{segOk ? `${(s1 - s0).toFixed(1)} s` : 'plage invalide'}</span>
          </div>
          <div className="row gap8 wrap">
            <B busy={busy} run={run} op="segment" extra={{ start: s0, end: s1 }} label="Extraire le segment" title={`Extrait ${fmt(s0)}–${fmt(s1)}`} icon={Scissors} disabled={!segOk} />
            <B busy={busy} run={run} op="audio" extra={{ start: s0, end: s1 }} label="Extraire le son du segment" title={`Son ${fmt(s0)}–${fmt(s1)}`} icon={Music} disabled={!segOk} />
            <label className="vt-in">Dernières <input className="input num" type="number" min="1" max="60" value={tail} onChange={(e) => setTail(Number(e.target.value))} /> s</label>
            <B busy={busy} run={run} op="segment" extra={{ start: Math.max(0, dur - tail), end: dur }} label={`Extraire les ${tail} dernières secondes`} title={`${tail} dernières secondes`} icon={Scissors} disabled={!dur || !(tail > 0)} />
          </div>
          <p className="muted tiny">Exemple : début 0:35.0, fin 0:40.0 → un extrait de 5 s, utilisable comme vidéo de référence (mouvement, caméra, scène précédente).</p>
        </div>
        <div className="vt-sec">
          <h4>Son</h4>
          <div className="row gap8 wrap">
            <B busy={busy} run={run} op="audio" extra={{}} label="Extraire tout le son" title="Son" icon={Music} />
            <B busy={busy} run={run} op="mute" extra={{}} label="Copie sans son" title="Sans son" icon={VolumeX} />
          </div>
          <div className="row gap8 wrap">
            <select className="input" value={audioId} onChange={(e) => setAudioId(e.target.value)}>
              {!audioChoices.length && <option value="">— aucun audio sur le canevas —</option>}
              {audioChoices.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
            <Segmented small value={mix ? 'mix' : 'replace'} onChange={(v) => setMix(v === 'mix')} options={[{ value: 'replace', label: 'Remplacer' }, { value: 'mix', label: 'Mixer' }]} />
            <B busy={busy} run={run} op="mux" extra={{ audioAssetId: audioId, mix }} label={mix ? 'Mixer avec la bande son' : 'Remplacer la bande son'} title={mix ? 'Son mixé' : 'Nouvelle bande son'} icon={Film} disabled={!audioId} />
          </div>
          <p className="muted tiny">Post-production : voix enregistrée, musique ou bruitages importés comme nœud audio, puis posés sur la vidéo.</p>
        </div>
        {videoChoices.length > 0 && (
          <div className="vt-sec">
            <h4>Assembler des scènes</h4>
            <div className="vt-concat">
              {videoChoices.map((v) => (
                <label key={v.id} className="row gap6 tiny"><input type="checkbox" checked={concat.includes(v.id)} onChange={(e) => setConcat((c) => (e.target.checked ? [...c, v.id] : c.filter((x) => x !== v.id)))} />{concat.includes(v.id) ? <b>{concat.indexOf(v.id) + 1}.</b> : null}{v.label}</label>
              ))}
            </div>
            <button type="button" className="btn ghost small" disabled={!!busy || concat.length < 1} onClick={async () => {
              setBusy('concat');
              try { const a = await API.derive({ op: 'concat', assetIds: [output.id, ...concat], canvasId }); onResult(a, { op: 'concat', label: 'Assemblage' }); toast('Scènes assemblées : nouveau nœud créé', 'success'); } catch (e) { toast(e.message, 'error'); } finally { setBusy(null); }
            }}>{busy === 'concat' ? <Spinner size={14} /> : <Layers size={14} />}Assembler cette vidéo puis {concat.length || '…'} autre{concat.length > 1 ? 's' : ''} (dans l’ordre coché)</button>
          </div>
        )}
      </div>
    </Modal>
  );
}
