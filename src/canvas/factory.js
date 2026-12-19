// Node factory shared by the canvas and the "Créer" page.
import { uid } from '../util.js';

export const TITLES = { text: 'Texte', image: 'Image', video: 'Vidéo', audio: 'Audio', group: 'Groupe' };

export function widthFor(type, ratio) {
  if (type === 'text') return 340;
  if (type === 'audio') return 320;
  const [w, h] = String(ratio || '16:9').split(':').map(Number);
  if (!w || !h) return 320;
  return w > h ? 380 : w === h ? 300 : 240;
}
export const ratioOfAsset = (a) => (a?.width && a?.height ? `${a.width}:${a.height}` : null);
export const outputFromAsset = (a) => ({ id: a.id, url: a.url, thumb: a.thumbUrl && a.thumbUrl !== a.url ? a.thumbUrl : undefined, kind: a.kind, width: a.width || null, height: a.height || null, name: a.name, ...(a.duration ? { duration: Math.round(a.duration * 100) / 100 } : {}) });

export function makeNode(type, position, data = {}, { width, height } = {}) {
  const id = uid(type.slice(0, 3));
  if (type === 'group') return { id, type, position, data: { title: TITLES.group, ...data }, width: width || 640, height: height || 420, zIndex: -1 };
  const ratio = data.params?.ratio || ratioOfAsset(data.outputs?.[0]) || (type === 'image' ? '1:1' : '16:9');
  return { id, type, position, data: { title: TITLES[type], status: 'idle', ...data }, width: width || widthFor(type, ratio) };
}

// Node from an uploaded / library asset.
export function nodeFromAsset(asset, position) {
  return makeNode(asset.kind, position, { title: asset.name?.replace(/\.[a-z0-9]{2,5}$/i, '') || TITLES[asset.kind], source: 'upload', status: 'done', outputs: [outputFromAsset(asset)], current: 0 });
}

// Text prompt for an LLM call made from a text node.
export function buildTextPrompt(instruction, inputs, currentText) {
  const parts = [];
  for (const t of inputs.filter((i) => i.kind === 'text' && i.text?.trim())) parts.push(`${t.tag} :\n${t.text.trim()}`);
  if (currentText?.trim()) parts.push(`Texte actuel :\n${currentText.trim()}`);
  const imgs = inputs.filter((i) => i.kind === 'image' && i.assetId).length;
  if (imgs) parts.push(`(${imgs} image${imgs > 1 ? 's' : ''} jointe${imgs > 1 ? 's' : ''} : Image1${imgs > 1 ? `…Image${imgs}` : ''})`);
  parts.push(`Demande :\n${String(instruction || '').replace(/@Texte(\d+)/gi, 'Texte$1').trim() || 'Améliore et complète ce texte.'}`);
  return parts.join('\n\n');
}
