// Files joined to an agent message. Images, videos and audios go to the library (assetId, usable as nodes and
// references); texts, Word documents and PDF are read here in the browser: PDF with Mozilla PDF.js (served
// from /vendor/pdfjs, loaded only when a PDF is joined), .docx unzipped with the browser's own decompressor.
// Short or visual PDF (plans, moodboards, scans) also get their first pages rendered as images.
import { API } from '../api.js';

export const ATTACH_ACCEPT = 'image/*,video/*,audio/*,.pdf,.docx,.txt,.md,.markdown,.csv,.tsv,.json,.srt,.vtt,.html,.htm,.xml,.yaml,.yml,.log';
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|srt|vtt|html?|xml|ya?ml|log)$/i;
const LIMITS = { media: 400 * 1024 * 1024, text: 5 * 1024 * 1024, docx: 50 * 1024 * 1024, pdf: 100 * 1024 * 1024 };
const PDF = { textPages: 300, textChars: 200000, imagePages: 4, sparseChars: 400, maxSide: 1600 };

export function attachKind(file) {
  const n = file?.name || ''; const t = file?.type || '';
  if (/^image\//.test(t) || /\.(png|jpe?g|webp|gif|avif)$/i.test(n)) return 'image';
  if (/^video\//.test(t) || /\.(mp4|mov|webm|mkv|m4v)$/i.test(n)) return 'video';
  if (/^audio\//.test(t) || /\.(mp3|wav|ogg|m4a|flac)$/i.test(n)) return 'audio';
  if (t === 'application/pdf' || /\.pdf$/i.test(n)) return 'pdf';
  if (/\.docx$/i.test(n)) return 'docx';
  if (/^text\//.test(t) || t === 'application/json' || TEXT_EXT.test(n)) return 'text';
  return null;
}
const mb = (n) => `${Math.round(n / 1024 / 1024)} Mo`;
const baseName = (n) => String(n || 'document').replace(/\.[a-z0-9]{2,5}$/i, '');

// One file -> { payload (sent to the server), view (shown in the chat) }. Errors are in French.
export async function prepareAttachment(file, { canvasId, onProgress } = {}) {
  const kind = attachKind(file);
  if (!kind) throw new Error(`« ${file.name} » : type non pris en charge (images, vidéos, audios, PDF, Word .docx, fichiers texte).`);
  if (kind === 'image' || kind === 'video' || kind === 'audio') {
    if (file.size > LIMITS.media) throw new Error(`« ${file.name} » : trop gros (${mb(LIMITS.media)} max).`);
    onProgress?.('Envoi…');
    const a = await API.upload(file, { canvasId });
    return { payload: { assetId: a.id, name: file.name }, view: { kind: a.kind, name: file.name, assetId: a.id, thumb: a.kind === 'image' ? a.thumbUrl : null, url: a.url, size: file.size, duration: a.duration } };
  }
  if (kind === 'text') {
    if (file.size > LIMITS.text) throw new Error(`« ${file.name} » : fichier texte trop gros (${mb(LIMITS.text)} max).`);
    const text = await file.text();
    return { payload: { kind: 'text', name: file.name, text }, view: { kind: 'text', name: file.name, chars: text.length, size: file.size } };
  }
  if (kind === 'docx') {
    if (file.size > LIMITS.docx) throw new Error(`« ${file.name} » : document trop gros (${mb(LIMITS.docx)} max).`);
    onProgress?.('Lecture…');
    const text = await docxText(file);
    return { payload: { kind: 'docx', name: file.name, text }, view: { kind: 'docx', name: file.name, chars: text.length, size: file.size } };
  }
  if (file.size > LIMITS.pdf) throw new Error(`« ${file.name} » : PDF trop gros (${mb(LIMITS.pdf)} max).`);
  const r = await pdfExtract(file, { canvasId, onProgress });
  return { payload: { kind: 'pdf', name: file.name, text: r.text, pages: r.pages, pageAssets: r.pageAssets }, view: { kind: 'pdf', name: file.name, chars: r.chars, pages: r.pages, pageImages: r.pageAssets.length, size: file.size } };
}

// ---------------------------------------------------------------- Word (.docx = zip + word/document.xml)
async function unzipEntry(buf, wanted) {
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Document Word illisible (ce n’est pas un vrai .docx).');
  const count = dv.getUint16(eocd + 10, true); let p = dv.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  for (let n = 0; n < count && p + 46 <= buf.byteLength; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true); const size = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true); const extraLen = dv.getUint16(p + 30, true); const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (name !== wanted) continue;
    const start = local + 30 + dv.getUint16(local + 26, true) + dv.getUint16(local + 28, true);
    const data = new Uint8Array(buf, start, size);
    if (method === 0) return dec.decode(data);
    if (method !== 8) throw new Error('Document Word compressé d’une façon non prise en charge.');
    const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
    return dec.decode(out);
  }
  return null;
}
const ENT = { lt: '<', gt: '>', quot: '"', apos: "'" };
export async function docxText(file) {
  const xml = await unzipEntry(await file.arrayBuffer(), 'word/document.xml');
  if (xml == null) throw new Error('Ce fichier .docx ne contient pas de texte Word.');
  return xml.replace(/<w:tab\/>/g, '\t').replace(/<w:(br|cr)\b[^>]*\/>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&(lt|gt|quot|apos);/g, (_, e) => ENT[e]).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&')
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ---------------------------------------------------------------- PDF (Mozilla PDF.js)
const VENDOR = '/vendor/pdfjs';
let pdfjsPromise = null;
function loadPdfjs() {
  pdfjsPromise ||= import(/* @vite-ignore */ `${location.origin}${VENDOR}/pdf.min.mjs`).then((m) => { m.GlobalWorkerOptions.workerSrc = `${VENDOR}/pdf.worker.min.mjs`; return m; });
  return pdfjsPromise.catch((e) => { pdfjsPromise = null; throw new Error(`Lecteur PDF indisponible (${e.message || e}).`); });
}
async function renderPage(doc, n) {
  const page = await doc.getPage(n);
  try {
    const v1 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, PDF.maxSide / Math.max(v1.width, v1.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width)); canvas.height = Math.max(1, Math.round(vp.height));
    await page.render({ canvas, viewport: vp, background: '#ffffff' }).promise;
    return await new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Rendu de la page impossible.'))), 'image/jpeg', 0.88));
  } finally { page.cleanup(); }
}
export async function pdfExtract(file, { canvasId, onProgress } = {}) {
  onProgress?.('Ouverture du PDF…');
  const pdfjs = await loadPdfjs();
  // PDF.js 6: the loading task owns the document (task.destroy() frees it and its worker)
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), wasmUrl: `${VENDOR}/wasm/`, cMapUrl: `${VENDOR}/cmaps/`, cMapPacked: true, standardFontDataUrl: `${VENDOR}/standard_fonts/`, iccUrl: `${VENDOR}/iccs/`, enableXfa: false });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    task.destroy().catch(() => {});
    throw new Error(/password/i.test(e?.name || e?.message || '') ? `« ${file.name} » est protégé par un mot de passe : ouvre-le et enregistre une copie sans mot de passe.` : `« ${file.name} » : PDF illisible (${e?.message || e}).`);
  }
  try {
    const pages = doc.numPages; const parts = []; let chars = 0;
    for (let i = 1; i <= Math.min(pages, PDF.textPages) && chars < PDF.textChars; i++) {
      onProgress?.(`Texte : page ${i}/${pages}`);
      const page = await doc.getPage(i);
      try {
        const tc = await page.getTextContent();
        const t = tc.items.map((it) => ('str' in it ? it.str + (it.hasEOL ? '\n' : ' ') : '')).join('').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').trim();
        parts.push(`--- page ${i} ---\n${t}`); chars += t.length;
      } finally { page.cleanup(); }
    }
    if (pages > PDF.textPages || chars >= PDF.textChars) parts.push(`--- (lecture arrêtée : ${pages} pages au total) ---`);
    // pages as images: whole short documents, and visual ones (plans, moodboards, scans) whatever their length
    const read = Math.min(pages, PDF.textPages);
    const visual = pages <= PDF.imagePages || chars / Math.max(1, read) < PDF.sparseChars;
    const pageAssets = [];
    if (visual) {
      for (let i = 1; i <= Math.min(pages, PDF.imagePages); i++) {
        onProgress?.(`Image de la page ${i}/${Math.min(pages, PDF.imagePages)}`);
        const blob = await renderPage(doc, i);
        const a = await API.upload(new File([blob], `${baseName(file.name)} - page ${i}.jpg`, { type: 'image/jpeg' }), { canvasId });
        pageAssets.push(a.id);
      }
    }
    return { text: parts.join('\n\n'), chars, pages, pageAssets };
  } finally { task.destroy().catch(() => {}); }
}
