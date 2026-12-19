// « Continuity Lock »: sheets for characters, sets, light, palette, style and ambience, kept outside the
// canvas (data/continuity.json) so every scene of every project can reuse them.
import { useEffect, useRef, useState } from 'react';
import { Plus, Trash2, Upload, Users, Mic, X, ImagePlus, AlertTriangle } from 'lucide-react';
import { Modal, Segmented, Spinner, useFilePicker } from '../ui.jsx';
import { API } from '../api.js';
import { toast, confirmDialog } from '../store.js';
import { cx } from '../util.js';
import { aliasProblem } from '../shared/multimodal.js';
import { SHEET_TYPES, sheetLabel, voiceAlias } from './refs.js';

let opened = 0;
const mark = (x) => (x ? { ...x, __open: ++opened } : null);
const empty = () => mark({ type: 'character', name: '', alias: '', description: '', images: [], imageUrls: [], voiceAssetId: null, voiceUrl: null, voiceConsent: false });

export default function ContinuityPanel({ open, onClose, sheets, reload, selection, canvasId, startNew }) {
  const [edit, setEdit] = useState(null); // sheet being edited (copy) or null
  const [busy, setBusy] = useState(false);
  const editRef = useRef(null); editRef.current = edit;
  useEffect(() => { if (open) setEdit(startNew ? empty() : null); }, [open, startNew]);
  const pickImages = useFilePicker(async (files) => {
    const target = editRef.current?.__open;
    setBusy(true);
    try {
      const added = [];
      for (const f of files) { if (!f.type.startsWith('image/')) continue; const a = await API.upload(f, { canvasId }); added.push(a); }
      setEdit((e) => (e && e.__open === target ? { ...e, images: [...e.images, ...added.map((a) => a.id)].slice(0, 12), imageUrls: [...(e.imageUrls || []), ...added.map((a) => a.thumbUrl)].slice(0, 12) } : e));
      if (editRef.current?.__open !== target && added.length) toast('Fiche fermée pendant l’envoi : les images sont dans la bibliothèque.', 'info');
    } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }, 'image/*', true);
  const pickVoice = useFilePicker(async (files) => {
    const f = files[0]; if (!f) return;
    const target = editRef.current?.__open;
    setBusy(true);
    try { const a = await API.upload(f, { canvasId }); if (a.kind !== 'audio') throw new Error('Choisis un fichier audio (MP3, WAV…).'); setEdit((e) => (e && e.__open === target ? { ...e, voiceAssetId: a.id, voiceUrl: a.url, voiceConsent: false } : e)); } catch (err) { toast(err.message, 'error'); } finally { setBusy(false); }
  }, 'audio/*', false);

  const save = async () => {
    const problem = aliasProblem(edit.alias);
    if (!edit.name.trim()) { toast('Donne un nom à la fiche.', 'info'); return; }
    if (problem) { toast(`Mention : ${problem}`, 'info'); return; }
    if (edit.voiceAssetId && !edit.voiceConsent) { toast('Coche l’autorisation d’utiliser cette voix, ou retire-la.', 'info'); return; }
    setBusy(true);
    try {
      const body = { type: edit.type, name: edit.name, alias: edit.alias, description: edit.description, images: edit.images, voiceAssetId: edit.voiceAssetId || '', voiceConsent: edit.voiceConsent };
      if (edit.id) await API.updateSheet(edit.id, body); else await API.createSheet(body);
      await reload(); setEdit(null); toast('Fiche enregistrée', 'success');
    } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
  };
  const remove = async (sh) => {
    if (!(await confirmDialog({ title: 'Supprimer la fiche', message: `Supprimer « ${sh.name} » ? Les scènes qui l’utilisent ne l’enverront plus (les images restent dans tes fichiers).`, confirmLabel: 'Supprimer', danger: true }))) return;
    try { await API.deleteSheet(sh.id); await reload(); if (edit?.id === sh.id) setEdit(null); } catch (e) { toast(e.message, 'error'); }
  };
  const selImages = (selection || []).filter((s) => s.kind === 'image' && !edit?.images.includes(s.id));
  const selAudio = (selection || []).find((s) => s.kind === 'audio');

  return (
    <Modal open={open} onClose={onClose} title="Continuité — personnages, décors, style" subtitle="Fiches réutilisables dans toutes les scènes et tous les canevas. Coche-les dans « Distribution » d’un nœud vidéo." width={1100} bodyClass="flush">
      <div className="cont">
        <div className="cont-list nowheel">
          <button type="button" className="btn primary small" onClick={() => setEdit(empty())}><Plus size={14} />Nouvelle fiche</button>
          {!sheets.length && <div className="muted tiny pad12">Aucune fiche pour l’instant.</div>}
          {sheets.map((sh) => (
            <div key={sh.id} className={cx('cont-card', edit?.id === sh.id && 'on')} onClick={() => { if (!busy) setEdit(mark({ ...sh, imageUrls: sh.imageUrls || [] })); }}>
              <div className="cont-thumbs">{sh.imageUrls?.slice(0, 3).map((u, i) => (u ? <img key={i} src={u} alt="" /> : <span key={i} className="cont-missing"><AlertTriangle size={12} /></span>))}{!sh.images.length && <span className="mm-ico"><Users size={16} /></span>}</div>
              <div className="grow"><b>{sh.name}</b> {sh.alias && <i className="muted">@{sh.alias}</i>}<div className="muted tiny">{sheetLabel(sh.type)} · {sh.images.length} image{sh.images.length > 1 ? 's' : ''}{sh.voiceAssetId ? ` · voix @${voiceAlias(sh)}` : ''}</div></div>
              <button type="button" className="icon-btn small" onClick={(e) => { e.stopPropagation(); remove(sh); }} aria-label="Supprimer"><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
        <div className="cont-form">
          {!edit ? <div className="muted pad24">Choisis une fiche à gauche ou crée-en une. Exemple : <b>Rayane</b> (@Rayane), 14 ans, 3 photos de face et de profil ; <b>Salon</b> (@Salon), le décor du film ; <b>Nana</b> avec sa voix autorisée (@VoixNana).</div> : (
            <>
              <Segmented value={edit.type} onChange={(v) => setEdit({ ...edit, type: v })} options={SHEET_TYPES.map((t) => ({ value: t.id, label: t.label }))} />
              <div className="row gap8">
                <label className="field grow"><span>Nom</span><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="Rayane" /></label>
                <label className="field"><span>Mention</span><div className="mm-alias big"><span>@</span><input value={edit.alias} onChange={(e) => setEdit({ ...edit, alias: e.target.value.replace(/\s+/g, '') })} placeholder="Rayane" maxLength={32} /></div></label>
              </div>
              {aliasProblem(edit.alias) && <div className="mm-note bad">{aliasProblem(edit.alias)}</div>}
              <label className="field"><span>Description (ajoutée au prompt de chaque scène)</span><textarea className="input" rows={4} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} placeholder="Garçon de 14 ans, peau ébène, cheveux courts, polo vert, sourire timide…" /></label>
              <div className="field"><span>Images de référence ({edit.images.length} / 12)</span>
                <div className="cont-imgs">
                  {edit.images.map((id, i) => (
                    <div key={id} className="cont-img">{edit.imageUrls[i] ? <img src={edit.imageUrls[i]} alt="" /> : <span className="cont-missing"><AlertTriangle size={14} /></span>}
                      <button type="button" onClick={() => setEdit({ ...edit, images: edit.images.filter((x) => x !== id), imageUrls: edit.imageUrls.filter((_, k) => k !== i) })} aria-label="Retirer"><X size={11} /></button></div>
                  ))}
                </div>
                <div className="row gap8 wrap">
                  <button type="button" className="btn ghost small" disabled={!selImages.length} onClick={() => setEdit({ ...edit, images: [...edit.images, ...selImages.map((s) => s.id)].slice(0, 12), imageUrls: [...edit.imageUrls, ...selImages.map((s) => s.thumb)].slice(0, 12) })}><ImagePlus size={14} />Ajouter les images sélectionnées ({selImages.length})</button>
                  <button type="button" className="btn ghost small" onClick={pickImages} disabled={busy}><Upload size={14} />Importer…</button>
                  <span className="muted tiny">Plusieurs angles (face, profil, plein pied) aident le modèle.</span>
                </div>
              </div>
              <div className="field"><span>Voix de référence (facultatif)</span>
                {edit.voiceAssetId ? (
                  <div className="cont-voice">
                    {edit.voiceUrl ? <audio src={edit.voiceUrl} controls preload="none" /> : <span className="muted"><Mic size={14} /> audio choisi</span>}
                    <button type="button" className="btn ghost small" onClick={() => setEdit({ ...edit, voiceAssetId: null, voiceUrl: null, voiceConsent: false })}><X size={13} />Retirer</button>
                  </div>
                ) : (
                  <div className="row gap8 wrap">
                    <button type="button" className="btn ghost small" disabled={!selAudio} onClick={() => setEdit({ ...edit, voiceAssetId: selAudio.id, voiceUrl: selAudio.url, voiceConsent: false })}><Mic size={14} />Utiliser l’audio sélectionné</button>
                    <button type="button" className="btn ghost small" onClick={pickVoice} disabled={busy}><Upload size={14} />Importer un audio…</button>
                  </div>
                )}
                {edit.voiceAssetId && <label className={cx('row gap6 cont-consent', !edit.voiceConsent && 'warn-t')}><input type="checkbox" checked={edit.voiceConsent} onChange={(e) => setEdit({ ...edit, voiceConsent: e.target.checked })} />J’ai l’autorisation de la personne pour utiliser sa voix. {edit.alias ? <i>Mention : @{voiceAlias(edit)}</i> : null}</label>}
              </div>
              <div className="mm-note">Les modèles s’inspirent des fiches : la ressemblance du visage, de la tenue et de la voix n’est jamais garantie.</div>
              <div className="row gap8 end">
                {busy && <Spinner size={15} />}
                <button type="button" className="btn ghost" onClick={() => setEdit(null)} disabled={busy}>Annuler</button>
                <button type="button" className="btn primary" onClick={save} disabled={busy}>Enregistrer la fiche</button>
              </div>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
