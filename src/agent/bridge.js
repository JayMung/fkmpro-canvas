// Link between the agent panel (always mounted) and the open canvas editor: the editor registers the
// handlers of the canvas tools; the panel calls them when the agent asks (single writer of the canvas).
let current = null; // { canvasId, name, handlers, selection() }
const listeners = new Set();
const emit = () => { for (const l of listeners) l(); };
export function registerCanvas(entry) {
  current = entry; emit();
  return () => { if (current === entry) { current = null; emit(); } };
}
export const openCanvas = () => current;
export function onCanvasChange(l) { listeners.add(l); return () => listeners.delete(l); }
export async function waitForCanvas(id, ms = 20000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (current?.canvasId === id) return current; await new Promise((r) => setTimeout(r, 200)); }
  return current?.canvasId === id ? current : null; // last look (timers are slowed in a background tab)
}
// Nodes created by the agent in this window: it may delete them without asking again.
export const agentCreated = new Set();
