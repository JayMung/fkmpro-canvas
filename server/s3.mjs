// Minimal S3-compatible client (AWS S3, Cloudflare R2, Backblaze B2, MinIO, Wasabi…), no dependency:
// AWS Signature Version 4 for signed PUT / DELETE and presigned temporary GET links.
// Used only to hand reference files to a provider that demands HTTPS links (GoodAPI): the bucket stays
// private, links expire, objects get random names and are deleted after the generation.
import crypto from 'node:crypto';

const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const encPath = (key) => String(key).split('/').map(enc).join('/');
const sha256hex = (b) => crypto.createHash('sha256').update(b).digest('hex');
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
export const EMPTY_SHA256 = sha256hex('');

export function amzDate(d = new Date()) { return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''); } // 20130524T000000Z

function signingKey(secret, day, region, service = 's3') {
  return hmac(hmac(hmac(hmac(`AWS4${secret}`, day), region), service), 'aws4_request');
}

// Where an object lives: path-style (endpoint/bucket/key, R2/MinIO/B2) or virtual-hosted (bucket.endpoint/key).
export function locate(cfg, key) {
  const u = new URL(cfg.endpoint);
  if (u.protocol !== 'https:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) throw new Error('Le point d’accès du stockage doit être en HTTPS.');
  const k = String(key || '').replace(/^\/+/, '');
  if (cfg.pathStyle === false) {
    const host = `${cfg.bucket}.${u.host}`;
    return { origin: `${u.protocol}//${host}`, host, path: `/${encPath(k)}` };
  }
  return { origin: `${u.protocol}//${u.host}`, host: u.host, path: `/${enc(cfg.bucket)}${k ? `/${encPath(k)}` : ''}` };
}

const canonicalQuery = (q) => Object.keys(q).sort().map((k) => `${enc(k)}=${enc(q[k] ?? '')}`).join('&');

// Authorization header for a request (header-based SigV4). `headers` must not contain Authorization.
export function signRequest(cfg, { method, key = '', query = {}, headers = {}, payloadHash = 'UNSIGNED-PAYLOAD', now = new Date() }) {
  const { host, path } = locate(cfg, key);
  const date = amzDate(now); const day = date.slice(0, 8);
  const region = cfg.region || 'auto';
  const h = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim().replace(/\s+/g, ' ')])), host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': date };
  const names = Object.keys(h).sort();
  const canonical = [method, path, canonicalQuery(query), names.map((n) => `${n}:${h[n]}\n`).join(''), names.join(';'), payloadHash].join('\n');
  const scope = `${day}/${region}/s3/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', date, scope, sha256hex(canonical)].join('\n');
  const signature = crypto.createHmac('sha256', signingKey(cfg.secretAccessKey, day, region)).update(toSign).digest('hex');
  return { ...h, authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${names.join(';')}, Signature=${signature}`, signature };
}

// Presigned link (query-string SigV4): anyone holding it can do `method` on the object until it expires.
export function presign(cfg, { method = 'GET', key, expires = 3600, now = new Date(), query = {} }) {
  const { origin, host, path } = locate(cfg, key);
  const date = amzDate(now); const day = date.slice(0, 8);
  const region = cfg.region || 'auto';
  const scope = `${day}/${region}/s3/aws4_request`;
  const q = { ...query, 'X-Amz-Algorithm': 'AWS4-HMAC-SHA256', 'X-Amz-Credential': `${cfg.accessKeyId}/${scope}`, 'X-Amz-Date': date, 'X-Amz-Expires': String(Math.max(1, Math.min(604800, Math.round(expires)))), 'X-Amz-SignedHeaders': 'host' };
  const canonical = [method, path, canonicalQuery(q), `host:${host}\n`, 'host', 'UNSIGNED-PAYLOAD'].join('\n');
  const toSign = ['AWS4-HMAC-SHA256', date, scope, sha256hex(canonical)].join('\n');
  const signature = crypto.createHmac('sha256', signingKey(cfg.secretAccessKey, day, region)).update(toSign).digest('hex');
  return `${origin}${path}?${canonicalQuery(q)}&X-Amz-Signature=${signature}`;
}

async function send(cfg, method, key, { body, contentType, signal, timeoutMs = 120000 } = {}) {
  const { origin, path } = locate(cfg, key);
  const payloadHash = body ? sha256hex(body) : EMPTY_SHA256;
  const headers = signRequest(cfg, { method, key, headers: contentType ? { 'content-type': contentType } : {}, payloadHash });
  delete headers.signature; delete headers.host;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('délai dépassé')), timeoutMs);
  const onAbort = () => ctrl.abort(signal.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(origin + path, { method, headers, body, signal: ctrl.signal });
    const text = await res.text();
    if (!res.ok) {
      const code = (text.match(/<Code>([^<]+)<\/Code>/) || [])[1] || '';
      const msg = (text.match(/<Message>([^<]+)<\/Message>/) || [])[1] || text.slice(0, 160);
      const err = new Error(`Stockage ${res.status}${code ? ` ${code}` : ''} : ${msg}`); err.status = res.status; throw err;
    }
    return { status: res.status, etag: res.headers.get('etag') };
  } finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); }
}
export const putObject = (cfg, key, body, contentType, opts = {}) => send(cfg, 'PUT', key, { ...opts, body, contentType, timeoutMs: 120000 + Math.ceil(body.length / 100000) * 1000 });
export const deleteObject = (cfg, key, opts = {}) => send(cfg, 'DELETE', key, opts);

// Is a link readable from outside? One byte is enough (presigned GET links refuse HEAD).
export async function checkUrl(url, { signal, timeoutMs = 30000 } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error('délai dépassé')), timeoutMs);
  const onAbort = () => ctrl.abort(signal.reason);
  signal?.addEventListener('abort', onAbort, { once: true });
  try {
    const res = await fetch(url, { headers: { Range: 'bytes=0-0' }, signal: ctrl.signal });
    await res.arrayBuffer().catch(() => null);
    return { ok: res.status === 200 || res.status === 206, status: res.status };
  } catch (e) { return { ok: false, status: 0, error: e.message }; } finally { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); }
}

// A presigned link holds a signature: never print it whole (logs, error messages).
export const redactSigned = (s) => String(s).replace(/([?&]X-Amz-(?:Signature|Credential)=)[^&\s"']+/gi, '$1…');
