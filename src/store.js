// Tiny global store (no dependency): catalog, settings, balance, theme, toasts, dialogs.
import { useSyncExternalStore } from 'react';
import { API } from './api.js';

const listeners = new Set();
const state = {
  catalog: null, catalogError: null, catalogLoading: false,
  settings: null, balance: null, session: null,
  theme: localStorage.getItem('fkm.theme') || 'dark',
  toasts: [], dialogs: [],
  agentOpen: false, // in-app agent chat panel
};
export function getState() { return state; }
export function setState(patch) { Object.assign(state, patch); for (const l of listeners) l(); }
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export function useApp(key) { return useSyncExternalStore(subscribe, () => state[key]); }

export async function loadCatalog(refresh = false) {
  setState({ catalogLoading: true });
  try { const c = await API.catalog(refresh); setState({ catalog: c, catalogError: null }); return c; }
  catch (e) { setState({ catalogError: e.message }); return null; }
  finally { setState({ catalogLoading: false }); }
}
export async function loadSettings() { try { setState({ settings: await API.settings() }); } catch { /* shown elsewhere */ } }
export function setTheme(t) { localStorage.setItem('fkm.theme', t); setState({ theme: t }); }

let toastId = 0;
export function toast(message, type = 'info', ms = 4200) {
  const id = ++toastId;
  setState({ toasts: [...state.toasts, { id, message, type }] });
  setTimeout(() => setState({ toasts: state.toasts.filter((t) => t.id !== id) }), ms);
}

// Promise-based dialogs rendered by <DialogHost/>
let dialogId = 0;
function openDialog(d) {
  return new Promise((resolve) => {
    const id = ++dialogId;
    setState({ dialogs: [...state.dialogs, { ...d, id, resolve: (v) => { setState({ dialogs: state.dialogs.filter((x) => x.id !== id) }); resolve(v); } }] });
  });
}
export const confirmDialog = (o) => openDialog({ type: 'confirm', ...o });
export const promptDialog = (o) => openDialog({ type: 'prompt', ...o });

// Remembered choices (last model per kind, last params...)
export const prefs = {
  get(k, def) { try { const v = localStorage.getItem(`fkm.${k}`); return v === null ? def : JSON.parse(v); } catch { return def; } },
  set(k, v) { try { localStorage.setItem(`fkm.${k}`, JSON.stringify(v)); } catch { /* quota */ } },
};
