import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, XCircle, FolderOpen, RefreshCw, KeyRound, PlugZap, HardDrive, ShieldCheck, Bot, Zap, ListChecks } from 'lucide-react';
import { API } from '../api.js';
import { useApp, loadCatalog, loadSettings, toast, setState, setDirtyPage } from '../store.js';
import { ModelPicker } from '../pickers.jsx';
import { Spinner } from '../ui.jsx';
import { cx, fmtBytes } from '../util.js';

// How the agent works (autonomous with a budget per request, or step by step), as the settings say.
const agentModeOf = (s) => ({ mode: s?.agent?.mode === 'guided' ? 'guided' : 'auto', budget: s?.agent?.budget ?? 5, autoMaxSteps: s?.agent?.autoMaxSteps || 150 });

function SecretRow({ label, info, value, onChange, placeholder }) {
  return (
    <div className="key-row">
      <div className="key-label"><KeyRound size={14} />{label}{info?.found ? <span className="ok"><CheckCircle2 size={13} />{info.preview}</span> : <span className="ko"><XCircle size={13} />non renseignée</span>}</div>
      <input className="input" value={value.file} onChange={(e) => onChange({ ...value, file: e.target.value })} placeholder="Chemin d’un fichier .txt (première ligne = la valeur)" spellCheck={false} />
      <input className="input" type="password" value={value.key} onChange={(e) => onChange({ ...value, key: e.target.value })} placeholder={info?.inline ? 'Valeur enregistrée (laisser vide pour la garder)' : placeholder} autoComplete="off" />
    </div>
  );
}

function KeyRow({ label, info, value, onChange }) {
  return (
    <div className="key-row">
      <div className="key-label"><KeyRound size={14} />{label}{info?.found ? <span className="ok"><CheckCircle2 size={13} />{info.preview}</span> : <span className="ko"><XCircle size={13} />clé introuvable</span>}</div>
      <input className="input" value={value.file} onChange={(e) => onChange({ ...value, file: e.target.value })} placeholder="Chemin du fichier .txt contenant la clé" spellCheck={false} />
      <input className="input" type="password" value={value.key} onChange={(e) => onChange({ ...value, key: e.target.value })} placeholder={info?.inline ? 'Clé collée enregistrée (laisser vide pour la garder)' : 'ou colle la clé directement (sk-…)'} autoComplete="off" />
    </div>
  );
}

export default function SettingsPage() {
  const settings = useApp('settings');
  const catalog = useApp('catalog');
  const [form, setForm] = useState(null);
  const savedRef = useRef(null); // form as saved, kept from the first change until the next save
  const agentInit = useRef(null); // agent mode / budget / steps as loaded (see below)
  const [tests, setTests] = useState({});
  const [stats, setStats] = useState(null);
  const [saving, setSaving] = useState(false);
  const [agentModels, setAgentModels] = useState([]);
  useEffect(() => { API.agentInfo().then((i) => setAgentModels(i.models || [])).catch(() => {}); }, []);

  useEffect(() => { loadSettings(); API.stats().then(setStats).catch(() => {}); }, []);
  useEffect(() => {
    if (!settings || form) return;
    const g = settings.providers.goodapi; const gu = settings.providers.guagu;
    setForm({
      goodEnabled: g.enabled, goodBase: g.baseUrl,
      keys: { image: { file: g.keys.image.file, key: '' }, text: { file: g.keys.text.file, key: '' }, video: { file: g.keys.video.file, key: '' } },
      guaguEnabled: gu.enabled, guaguBase: gu.baseUrl, guaguKey: { file: gu.key.file, key: '' },
      demoEnabled: settings.providers.demo.enabled,
      agent: { modelId: settings.agent?.modelId || 'goodapi:gpt-5.6-terra', roots: (settings.agent?.roots || []).join('\n'), ...agentModeOf(settings), confirmGenerations: settings.agent?.confirmGenerations !== false, maxSteps: settings.agent?.maxSteps || 16, userName: settings.agent?.userName || '', about: settings.agent?.about || '' },
      place: settings.place || '',
      storage: (() => { const st = settings.storage || {}; return { enabled: !!st.enabled, endpoint: st.endpoint || '', region: st.region || 'auto', bucket: st.bucket || '', pathStyle: st.pathStyle !== false, prefix: st.prefix || 'fkm-refs/', expiresMinutes: st.expiresMinutes || 360, deleteAfter: st.deleteAfter !== false, accessKeyId: { file: st.accessKeyId?.file || '', key: '' }, secretAccessKey: { file: st.secretAccessKey?.file || '', key: '' } }; })(),
      defaults: { ...settings.defaults }, confirmAbove: settings.confirmAbove, concurrency: { ...settings.concurrency },
    });
    agentInit.current = agentModeOf(settings);
  }, [settings, form]);
  // Mode and budget may also change from the agent panel: followed here unless edited on this page (and only
  // sent on save when edited here, so an open page never puts back an old value).
  useEffect(() => {
    const now = settings && agentModeOf(settings); const ai = agentInit.current;
    if (!form || !now || !ai || (now.mode === ai.mode && now.budget === ai.budget && now.autoMaxSteps === ai.autoMaxSteps)) return;
    setForm((f) => ({ ...f, agent: { ...f.agent, ...(f.agent.mode === ai.mode ? { mode: now.mode } : {}), ...(String(f.agent.budget) === String(ai.budget) ? { budget: now.budget } : {}), ...(String(f.agent.autoMaxSteps) === String(ai.autoMaxSteps) ? { autoMaxSteps: now.autoMaxSteps } : {}) } }));
    agentInit.current = now;
  }, [settings]); // eslint-disable-line react-hooks/exhaustive-deps

  const unsavedNow = !!form && savedRef.current !== null && savedRef.current !== JSON.stringify(form);
  useEffect(() => { setDirtyPage(unsavedNow ? 'Paramètres' : null); }, [unsavedNow]);
  useEffect(() => () => setDirtyPage(null), []);

  if (!form) return <div className="center pad40"><Spinner size={22} /></div>;
  const set = (p) => { savedRef.current ??= JSON.stringify(form); setForm((f) => ({ ...f, ...p })); };
  const unsaved = savedRef.current !== null && savedRef.current !== JSON.stringify(form);
  const mustSave = () => { if (!unsaved) return false; toast('Enregistre d’abord tes modifications : le test utilise les paramètres enregistrés.', 'info', 5000); return true; };
  const keyPatch = (v) => ({ file: v.file, ...(v.key ? { key: v.key } : {}) });

  async function save() {
    setSaving(true);
    try {
      const next = await API.saveSettings({
        providers: {
          goodapi: { enabled: form.goodEnabled, baseUrl: form.goodBase, keys: { image: keyPatch(form.keys.image), text: keyPatch(form.keys.text), video: keyPatch(form.keys.video) } },
          guagu: { enabled: form.guaguEnabled, baseUrl: form.guaguBase, key: keyPatch(form.guaguKey) },
          demo: { enabled: form.demoEnabled },
        },
        agent: { modelId: form.agent.modelId, roots: form.agent.roots.split(/\r?\n/).map((x) => x.trim()).filter(Boolean), confirmGenerations: form.agent.confirmGenerations, maxSteps: Number(form.agent.maxSteps) || 16, userName: form.agent.userName, about: form.agent.about,
          ...(form.agent.mode !== agentInit.current?.mode ? { mode: form.agent.mode } : {}),
          ...(String(form.agent.budget).trim() !== '' && Number.isFinite(Number(String(form.agent.budget).replace(',', '.'))) && String(form.agent.budget) !== String(agentInit.current?.budget) ? { budget: Number(String(form.agent.budget).replace(',', '.')) } : {}),
          ...(String(form.agent.autoMaxSteps) !== String(agentInit.current?.autoMaxSteps) ? { autoMaxSteps: Number(form.agent.autoMaxSteps) || 150 } : {}) },
        place: form.place,
        storage: { ...form.storage, expiresMinutes: Number(form.storage.expiresMinutes), accessKeyId: keyPatch(form.storage.accessKeyId), secretAccessKey: keyPatch(form.storage.secretAccessKey) },
        defaults: form.defaults, confirmAbove: Number(form.confirmAbove), concurrency: form.concurrency,
      });
      setState({ settings: next });
      setForm((f) => ({ ...f, keys: { image: { ...f.keys.image, key: '' }, text: { ...f.keys.text, key: '' }, video: { ...f.keys.video, key: '' } }, guaguKey: { ...f.guaguKey, key: '' }, storage: { ...f.storage, accessKeyId: { ...f.storage.accessKeyId, key: '' }, secretAccessKey: { ...f.storage.secretAccessKey, key: '' } } }));
      savedRef.current = null;
      toast('Paramètres enregistrés', 'success');
      loadCatalog(true);
    } catch (e) { toast(e.message, 'error'); } finally { setSaving(false); }
  }
  async function testStorage() {
    if (mustSave()) return;
    setTests((t) => ({ ...t, storage: { loading: true } }));
    try { const r = await API.testStorage(); setTests((t) => ({ ...t, storage: r })); } catch (e) { setTests((t) => ({ ...t, storage: { ok: false, message: e.message } })); }
  }
  async function test(name) {
    if (mustSave()) return;
    setTests((t) => ({ ...t, [name]: { loading: true } }));
    try { const r = await API.testProvider(name); setTests((t) => ({ ...t, [name]: r })); } catch (e) { setTests((t) => ({ ...t, [name]: { ok: false, message: e.message } })); }
    loadCatalog(true);
  }
  const TestResult = ({ name }) => { const t = tests[name]; if (!t) return null; if (t.loading) return <span className="muted row gap6"><Spinner size={14} />Test en cours…</span>; return <span className={cx('test-result', t.ok ? 'ok' : 'ko')}>{t.ok ? <CheckCircle2 size={14} /> : <XCircle size={14} />}{t.message}</span>; };
  const p = settings.providers;

  return (
    <div className="listing settings">
      <div className="listing-head"><div><h1>Paramètres</h1><p className="muted">Tes clés restent sur ce PC : elles sont lues par le serveur local et ne sont jamais envoyées au navigateur.</p></div>
        <button type="button" className="btn primary" onClick={save} disabled={saving}>{saving && <Spinner size={15} />}Enregistrer</button></div>

      <section className="card">
        <div className="card-head"><div><h2>GoodAPI</h2><p className="muted">Passerelle compatible OpenAI : images (GPT Image, Nano Banana, Seedream…), texte (GPT‑5.6/6), vidéo (Seedance, Veo). Une clé par usage.</p></div>
          <label className="switch"><input type="checkbox" checked={form.goodEnabled} onChange={(e) => set({ goodEnabled: e.target.checked })} /><span />Activé</label></div>
        <label className="field"><span>Adresse</span><input className="input" value={form.goodBase} onChange={(e) => set({ goodBase: e.target.value })} /></label>
        {['image', 'text', 'video'].map((k) => <KeyRow key={k} label={{ image: 'Clé images', text: 'Clé texte', video: 'Clé vidéo' }[k]} info={p.goodapi.keys[k]} value={form.keys[k]} onChange={(v) => set({ keys: { ...form.keys, [k]: v } })} />)}
        <div className="row gap8"><button type="button" className="btn ghost" onClick={() => test('goodapi')}><PlugZap size={15} />Tester la connexion</button><TestResult name="goodapi" /></div>
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Guagu</h2><p className="muted">GPT Image 2.5 et les variantes Seedance 2.5 / Wan 4 de Guagu Studio. Commandes idempotentes : jamais de double débit en cas de coupure.</p></div>
          <label className="switch"><input type="checkbox" checked={form.guaguEnabled} onChange={(e) => set({ guaguEnabled: e.target.checked })} /><span />Activé</label></div>
        <label className="field"><span>Adresse</span><input className="input" value={form.guaguBase} onChange={(e) => set({ guaguBase: e.target.value })} /></label>
        <KeyRow label="Clé Guagu" info={p.guagu.key} value={form.guaguKey} onChange={(v) => set({ guaguKey: v })} />
        <div className="row gap8"><button type="button" className="btn ghost" onClick={() => test('guagu')}><PlugZap size={15} />Tester et lire le solde</button><TestResult name="guagu" /></div>
      </section>

      <section className="card">
        <div className="card-head"><div><h2><Bot size={18} /> Agent IA</h2><p className="muted">Le chat de l’application (bouton « Agent » ou touche A) : il utilise tes modèles de chat GoodAPI (GPT, Claude, Muse…), crée et relie des nœuds, prépare des scènes, lance des générations <b>selon le mode choisi ci-dessous</b>, et lit / importe des fichiers <b>uniquement</b> dans les dossiers ci-dessous (jamais de suppression, d’écriture ni de commande ; les fichiers de clés restent inaccessibles).</p></div></div>
        <div className="agent-modes">
          <label className={cx('agent-mode-card', form.agent.mode === 'auto' && 'on')}><input type="radio" name="agent-mode" checked={form.agent.mode === 'auto'} onChange={() => set({ agent: { ...form.agent, mode: 'auto' } })} />
            <span><b><Zap size={14} /> Autonome</b>L’agent réalise ta demande de bout en bout : il crée les nœuds, lance les générations, attend les résultats et enchaîne les étapes, sans te redemander. Tu peux lui écrire pendant qu’il travaille ; il ne te pose une question que s’il lui manque une information indispensable ou si le budget est atteint.</span></label>
          <label className={cx('agent-mode-card', form.agent.mode === 'guided' && 'on')}><input type="radio" name="agent-mode" checked={form.agent.mode === 'guided'} onChange={() => set({ agent: { ...form.agent, mode: 'guided' } })} />
            <span><b><ListChecks size={14} /> Pas à pas</b>L’agent prépare et te demande avant chaque génération ; il s’arrête après quelques étapes.</span></label>
        </div>
        {form.agent.mode === 'auto' ? (
          <div className="row gap12 wrap">
            <label className="field inline"><span>Budget par demande</span><input className="input num" type="number" min="0" max="1000" step="0.5" value={form.agent.budget} onChange={(e) => set({ agent: { ...form.agent, budget: e.target.value } })} /><span>cr</span></label>
            <label className="field inline"><span>Étapes max par demande</span><input className="input num" type="number" min="20" max="400" value={form.agent.autoMaxSteps} onChange={(e) => set({ agent: { ...form.agent, autoMaxSteps: e.target.value } })} /></label>
            <p className="muted tiny agent-mode-help">Budget = générations lancées + chat de la demande. Dans cette limite, l’agent lance ses générations sans te demander ; au-delà, il te pose une seule question : prolonger ou s’arrêter et résumer. 0 = il te demande avant chaque image ou vidéo payante (le chat et les nœuds texte restent facturés au token, limités par le nombre d’étapes). Un prix inconnu demande toujours ton accord.</p>
          </div>
        ) : (
          <div className="row gap12 wrap">
            <label className="field inline"><span>Étapes max par demande</span><input className="input num" type="number" min="4" max="40" value={form.agent.maxSteps} onChange={(e) => set({ agent: { ...form.agent, maxSteps: e.target.value } })} /></label>
            <label className="row gap6"><input type="checkbox" checked={form.agent.confirmGenerations} onChange={(e) => set({ agent: { ...form.agent, confirmGenerations: e.target.checked } })} />Toujours me demander avant une génération lancée par l’agent (sinon : même règle que le seuil de confirmation ci-dessous)</label>
          </div>
        )}
        <div className="row gap12 wrap">
          <label className="field"><span>Modèle par défaut</span>
            <select className="input" value={form.agent.modelId} onChange={(e) => set({ agent: { ...form.agent, modelId: e.target.value } })}>
              {agentModels.map((m) => <option key={m.id} value={m.id}>{m.label} — {m.ratio === 0 ? 'gratuit' : m.ratio ? `prix ×${m.ratio}` : m.provider}</option>)}
              {!agentModels.some((m) => m.id === form.agent.modelId) && <option value={form.agent.modelId}>{form.agent.modelId}</option>}
            </select></label>
          <label className="field inline"><span>Ton prénom (l’agent s’adresse à toi)</span><input className="input" maxLength={60} value={form.agent.userName} placeholder="facultatif" onChange={(e) => set({ agent: { ...form.agent, userName: e.target.value } })} /></label>
          <label className="field inline grow"><span>Contexte (activité, ville…)</span><input className="input wide" maxLength={200} value={form.agent.about} placeholder="ex. studio d’architecture à Lyon" onChange={(e) => set({ agent: { ...form.agent, about: e.target.value } })} /></label>
        </div>
        <label className="field"><span>Dossiers du PC accessibles à l’agent (un par ligne, lecture et import seulement)</span>
          <textarea className="input" rows={5} value={form.agent.roots} onChange={(e) => set({ agent: { ...form.agent, roots: e.target.value } })} placeholder={'C:\\Users\\…\\Pictures\nD:\\Projets'} spellCheck={false} /></label>
        <p className="muted tiny">Vide = Documents, Images, Vidéos, Téléchargements et Bureau. Les dossiers système (Windows, Program Files, AppData) sont refusés ; les fichiers cachés et les fichiers de clés ne sont jamais lisibles. Le chat est facturé au token par GoodAPI (sauf « Démo agent ») : le coût de chaque réponse s’affiche dans le panneau. Les <b>skills</b> (procédures réutilisables, tag <code>/nom</code>) se gèrent avec le bouton ≡ du panneau Agent ; ils sont enregistrés dans data/skills.</p>
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Stockage privé des références (GoodAPI vidéo)</h2><p className="muted">GoodAPI n’accepte les images, vidéos et audios de référence que sous forme de <b>liens HTTPS</b>. Pour ne jamais publier tes fichiers, l’application les copie dans <b>ton</b> compartiment privé compatible S3 (Cloudflare R2, AWS S3, Backblaze B2, MinIO…), sous un nom aléatoire, et donne à GoodAPI un <b>lien signé qui expire</b>, vérifié avant l’envoi ; la copie est supprimée après la génération. Guagu n’en a pas besoin (envoi officiel).</p></div>
          <label className="switch"><input type="checkbox" checked={form.storage.enabled} onChange={(e) => set({ storage: { ...form.storage, enabled: e.target.checked } })} /><span />Activé</label></div>
        <div className="row gap8 wrap">
          <label className="field grow"><span>Point d’accès (https://…)</span><input className="input" value={form.storage.endpoint} onChange={(e) => set({ storage: { ...form.storage, endpoint: e.target.value } })} placeholder="https://<id-compte>.r2.cloudflarestorage.com" spellCheck={false} /></label>
          <label className="field"><span>Région</span><input className="input" value={form.storage.region} onChange={(e) => set({ storage: { ...form.storage, region: e.target.value } })} placeholder="auto" /></label>
          <label className="field"><span>Compartiment (bucket)</span><input className="input" value={form.storage.bucket} onChange={(e) => set({ storage: { ...form.storage, bucket: e.target.value } })} placeholder="fkmpro-refs" spellCheck={false} /></label>
        </div>
        <SecretRow label="Identifiant de clé d’accès" info={p.storage?.accessKeyId} value={form.storage.accessKeyId} onChange={(v) => set({ storage: { ...form.storage, accessKeyId: v } })} placeholder="Access Key ID" />
        <SecretRow label="Clé secrète" info={p.storage?.secretAccessKey} value={form.storage.secretAccessKey} onChange={(v) => set({ storage: { ...form.storage, secretAccessKey: v } })} placeholder="Secret Access Key" />
        <div className="row gap12 wrap">
          <label className="field inline"><span>Durée de validité des liens</span><input className="input num" type="number" min="15" max="1440" value={form.storage.expiresMinutes} onChange={(e) => set({ storage: { ...form.storage, expiresMinutes: e.target.value } })} /><span>minutes</span></label>
          <label className="row gap6"><input type="checkbox" checked={form.storage.deleteAfter} onChange={(e) => set({ storage: { ...form.storage, deleteAfter: e.target.checked } })} />Supprimer les copies après chaque génération</label>
          <label className="row gap6"><input type="checkbox" checked={!form.storage.pathStyle} onChange={(e) => set({ storage: { ...form.storage, pathStyle: !e.target.checked } })} />Adresse « bucket.domaine » (AWS)</label>
        </div>
        <div className="row gap8"><button type="button" className="btn ghost" onClick={testStorage}><HardDrive size={15} />Tester le stockage</button><span className="muted tiny">Enregistre d’abord. Le test envoie 16 octets, les relit par lien signé, vérifie que l’accès sans signature est refusé, puis les supprime.</span></div>
        <div className="row gap8"><TestResult name="storage" />{tests.storage?.ok && tests.storage.private === false && <span className="test-result ko"><ShieldCheck size={14} />Compartiment public ?</span>}</div>
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Mode Démo</h2><p className="muted">Modèles gratuits et hors ligne (images de test, mire vidéo, texte fictif) pour essayer le canevas sans dépenser de crédits.</p></div>
          <label className="switch"><input type="checkbox" checked={form.demoEnabled} onChange={(e) => set({ demoEnabled: e.target.checked })} /><span />Activé</label></div>
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Génération</h2><p className="muted">Modèles proposés par défaut et garde-fou sur les dépenses.</p></div>
          <button type="button" className="btn ghost" onClick={() => loadCatalog(true)}><RefreshCw size={15} />Actualiser le catalogue</button></div>
        <div className="defaults">
          {['image', 'video', 'text'].map((k) => (
            <div key={k} className="field"><span>Modèle {k === 'image' ? 'image' : k === 'video' ? 'vidéo' : 'texte'} par défaut</span>
              <ModelPicker catalog={catalog} kind={k} value={form.defaults[k]} onChange={(id) => set({ defaults: { ...form.defaults, [k]: id } })} placement="bottom" /></div>
          ))}
        </div>
        <label className="field inline"><span>Lieu des projets</span><input className="input" maxLength={80} value={form.place} placeholder="ex. Lubumbashi, DR Congo" onChange={(e) => set({ place: e.target.value })} /><span className="muted tiny">utilisé par les préréglages « personnes » et « arbres » (en anglais de préférence)</span></label>
        <label className="field inline"><span>Demander confirmation à partir de</span><input className="input num" type="number" min="0" step="0.1" value={form.confirmAbove} onChange={(e) => set({ confirmAbove: e.target.value })} /><span>crédits par génération</span></label>
        <div className="field inline"><span>Générations simultanées</span>
          {['image', 'video', 'text'].map((k) => <label key={k} className="row gap6">{k === 'image' ? 'images' : k === 'video' ? 'vidéos' : 'textes'}<input className="input num" type="number" min="1" max="8" value={form.concurrency[k]} onChange={(e) => set({ concurrency: { ...form.concurrency, [k]: Number(e.target.value) } })} /></label>)}
        </div>
        {catalog && <p className="muted tiny">Catalogue : {catalog.image.length} modèles image · {catalog.video.length} vidéo · {catalog.text.length} texte. {Object.entries(catalog.providers).map(([k, v]) => `${v.label} ${v.disabled ? 'désactivé' : v.ok ? '✓' : `✗ ${v.error || ''}`}`).join(' · ')}</p>}
      </section>

      <section className="card">
        <div className="card-head"><div><h2>Stockage</h2><p className="muted">Canevas, fichiers et historique sont enregistrés dans ce dossier (sauvegarde-le pour tout conserver).</p></div>
          <button type="button" className="btn ghost" onClick={() => API.openDataFolder()}><FolderOpen size={15} />Ouvrir le dossier</button></div>
        <code className="path">{settings.dataDir}</code>
        {stats && <p className="muted tiny">{fmtBytes(stats.storage.bytes)} · {stats.storage.files} fichiers · {stats.canvases} canevas · {stats.assets} médias</p>}
      </section>
    </div>
  );
}
