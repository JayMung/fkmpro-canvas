// Starts a generation, asking first when it spends credits. Same rule as the server, which refuses an
// unconfirmed paid job with 409: the server's message is then shown and the job re-sent once confirmed.
import { API } from './api.js';
import { confirmDialog, getState } from './store.js';

export function needsConfirm(model, kind, cost) {
  if (!model || model.provider === 'demo') return false;
  if (cost?.amount == null) return kind !== 'text'; // unknown price: images and videos are billed (text: per token, cheap)
  return cost.amount > 0 && cost.amount >= (getState().settings?.confirmAbove ?? 1);
}
const fmtCr = (n) => String(Math.round((Number(n) || 0) * 1000) / 1000).replace('.', ',');

// Resolves to the created job, or null when the user cancelled. `onStart` runs once confirmed, just before sending.
// `confirmed: true` = the caller already asked the user.
// forceConfirm: ask even below the threshold (generations requested by the agent in « pas à pas » mode), except
// free Demo models.
// budgetLeft (number): generation launched by the agent in autonomous mode — no question while its known price
// fits in what is left of the request's budget; above it, or with an unknown price (or an unpublished surcharge),
// the user is asked once.
// signal: the agent's run stopped (or gave up on this action): its questions close and nothing is launched.
export async function launchJob(input, { model, cost, detail = '', onStart, confirmed: already = false, forceConfirm = false, budgetLeft = null, signal = null } = {}) {
  let confirmed = !!already;
  if (signal?.aborted) return null;
  const paid = !!model && model.provider !== 'demo';
  const ask = (title, message) => confirmDialog({ title, message, confirmLabel: 'Lancer', initialFocus: 'cancel', signal });
  if (!confirmed && paid && Number.isFinite(budgetLeft)) {
    if (cost?.extraUnknown) {
      if (!(await ask('Supplément au prix inconnu', `${model.label}${model.providerLabel ? ` (${model.providerLabel})` : ''} — coût estimé ${cost.label}${detail}, plus un supplément non publié pour les vidéos de référence : l’agent ne peut pas le compter dans son budget. Lancer quand même ?`))) return null;
      confirmed = true;
    } else if (cost?.amount != null) {
      if (cost.amount > budgetLeft + 1e-9 && !(await ask('Budget de l’agent dépassé', `${model.label}${model.providerLabel ? ` (${model.providerLabel})` : ''} — coût estimé ${cost.label}${detail}. Il reste ${fmtCr(budgetLeft)} cr sur le budget de cette demande : lancer quand même ?`))) return null;
      confirmed = true;
    } else if (input.kind !== 'text') { // text: billed per token, counted with the chat
      if (!(await ask('Prix inconnu', `${model.label}${model.providerLabel ? ` (${model.providerLabel})` : ''} — prix inconnu${detail} : l’agent ne peut pas le compter dans son budget. Lancer quand même ?`))) return null;
      confirmed = true;
    }
  } else if (!confirmed && (needsConfirm(model, input.kind, cost) || (forceConfirm && paid))) {
    const price = cost?.amount == null ? (input.kind === 'text' ? 'facturé au token' : `prix inconnu (${input.kind === 'video' ? 'une vidéo coûte souvent plusieurs crédits' : 'image facturée'})`) : `coût estimé ${cost.label}`;
    // asked by the agent (forceConfirm): the user may be typing elsewhere, so the focus goes to « Annuler »
    const ok = await confirmDialog({ title: 'Confirmer la génération', message: `${model.label}${model.providerLabel ? ` (${model.providerLabel})` : ''} — ${price}${detail}. Lancer ?`, confirmLabel: 'Lancer', ...(forceConfirm ? { initialFocus: 'cancel' } : {}), signal });
    if (!ok) return null;
    confirmed = true;
  }
  if (signal?.aborted) return null; // stopped while a question was open
  onStart?.();
  try {
    // confirmedCost: the amount shown; the server asks again if its own amount is higher (never pay more than seen)
    return await API.createJob({ ...input, confirmed, ...(confirmed && cost?.amount != null ? { confirmedCost: cost.amount } : {}) });
  } catch (e) {
    if (e.status !== 409) throw e;
    if (!(await confirmDialog({ title: 'Confirmer la génération', message: e.message, confirmLabel: 'Lancer', ...(forceConfirm || budgetLeft !== null ? { initialFocus: 'cancel' } : {}), signal })) || signal?.aborted) return null;
    return API.createJob({ ...input, confirmed: true });
  }
}
