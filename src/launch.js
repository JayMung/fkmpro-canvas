// Starts a generation, asking first when it spends credits. Same rule as the server, which refuses an
// unconfirmed paid job with 409: the server's message is then shown and the job re-sent once confirmed.
import { API } from './api.js';
import { confirmDialog, getState } from './store.js';

export function needsConfirm(model, kind, cost) {
  if (!model || model.provider === 'demo') return false;
  if (cost?.amount == null) return kind !== 'text'; // unknown price: images and videos are billed (text: per token, cheap)
  return cost.amount > 0 && cost.amount >= (getState().settings?.confirmAbove ?? 1);
}

// Resolves to the created job, or null when the user cancelled. `onStart` runs once confirmed, just before sending.
// `confirmed: true` = the caller already asked the user.
// forceConfirm: ask even below the threshold (generations requested by the agent), except free Demo models.
export async function launchJob(input, { model, cost, detail = '', onStart, confirmed: already = false, forceConfirm = false } = {}) {
  let confirmed = !!already;
  if (!confirmed && (needsConfirm(model, input.kind, cost) || (forceConfirm && model?.provider !== 'demo'))) {
    const price = cost?.amount == null ? (input.kind === 'text' ? 'facturé au token' : `prix inconnu (${input.kind === 'video' ? 'une vidéo coûte souvent plusieurs crédits' : 'image facturée'})`) : `coût estimé ${cost.label}`;
    // asked by the agent (forceConfirm): the user may be typing elsewhere, so the focus goes to « Annuler »
    const ok = await confirmDialog({ title: 'Confirmer la génération', message: `${model.label}${model.providerLabel ? ` (${model.providerLabel})` : ''} — ${price}${detail}. Lancer ?`, confirmLabel: 'Lancer', ...(forceConfirm ? { initialFocus: 'cancel' } : {}) });
    if (!ok) return null;
    confirmed = true;
  }
  onStart?.();
  try {
    // confirmedCost: the amount shown; the server asks again if its own amount is higher (never pay more than seen)
    return await API.createJob({ ...input, confirmed, ...(confirmed && cost?.amount != null ? { confirmedCost: cost.amount } : {}) });
  } catch (e) {
    if (e.status !== 409) throw e;
    if (!(await confirmDialog({ title: 'Confirmer la génération', message: e.message, confirmLabel: 'Lancer', ...(forceConfirm ? { initialFocus: 'cancel' } : {}) }))) return null;
    return API.createJob({ ...input, confirmed: true });
  }
}
