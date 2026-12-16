// Servizio online del catalogo (Cloudflare Worker).
// Il sito è fatto di file statici (cartella dist): Cloudflare li serve da solo.
// Questo codice entra in gioco solo per:
//   /auth/...        accesso con Google
//   /api/editor/...  l'editor online (passa alla "sala d'attesa", worker/catalogo.mjs)
//   pagine non trovate (e i file appena caricati, non ancora sul sito)
import * as gh from './github.mjs';
export { Catalogo } from './catalogo.mjs';

const SETTE_GIORNI = 7 * 24 * 3600;
const enc = new TextEncoder();
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const daB64url = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));

// ---------------------------------------------------------------- sessione (cookie firmato)
async function chiave(env) {
  if (!env.SESSION_SECRET) throw new Error('Manca SESSION_SECRET');
  return crypto.subtle.importKey('raw', enc.encode(env.SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}
async function firma(env, dati) {
  const corpo = b64url(enc.encode(JSON.stringify(dati)));
  const f = await crypto.subtle.sign('HMAC', await chiave(env), enc.encode(corpo));
  return `${corpo}.${b64url(f)}`;
}
async function verifica(env, valore) {
  if (!valore || !valore.includes('.')) return null;
  const [corpo, f] = valore.split('.');
  const firmaB = Uint8Array.from(daB64url(f), (c) => c.charCodeAt(0));
  const ok = await crypto.subtle.verify('HMAC', await chiave(env), firmaB, enc.encode(corpo));
  if (!ok) return null;
  const d = JSON.parse(new TextDecoder().decode(Uint8Array.from(daB64url(corpo), (c) => c.charCodeAt(0))));
  return d.scade > Date.now() / 1000 ? d : null;
}
const cookie = (req, nome) => (req.headers.get('Cookie') ?? '').split(/;\s*/).find((c) => c.startsWith(`${nome}=`))?.slice(nome.length + 1) ?? null;
const imposta = (nome, valore, eta) => `${nome}=${valore}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${eta}`;

const pagina = (titolo, testo, stato = 200) => new Response(`<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${titolo} · The Whole IED Catalogue</title><style>body{margin:0;min-height:100vh;display:grid;place-content:center;padding:24px;font:17px/1.5 system-ui,sans-serif;color:#222;text-align:center}h1{font-size:28px;margin:0 0 12px}a{color:#e30613}p{max-width:34em;margin:0 auto 12px}</style></head><body><main><h1>${titolo}</h1>${testo}</main></body></html>`, { status: stato, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' } });

const sala = (env) => env.CATALOGO.get(env.CATALOGO.idFromName('catalogo'));
const chiediSala = (env, azione, utente, init = {}) => sala(env).fetch(`https://sala/${azione}${init.query ?? ''}`, {
  method: init.method ?? 'GET', body: init.body, headers: { 'X-Utente': encodeURIComponent(JSON.stringify(utente ?? {})), ...(init.headers ?? {}) },
});

// ---------------------------------------------------------------- accesso con Google
async function login(req, env) {
  const url = new URL(req.url);
  const stato = b64url(crypto.getRandomValues(new Uint8Array(18)));
  const dopo = url.searchParams.get('dopo')?.startsWith('/') ? url.searchParams.get('dopo') : '/editor/';
  const g = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  g.search = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, redirect_uri: `${url.origin}/auth/callback`, response_type: 'code', scope: 'openid email profile', state: stato, prompt: 'select_account' });
  return new Response(null, { status: 302, headers: { Location: g.toString(), 'Set-Cookie': imposta('accesso_stato', `${stato}|${encodeURIComponent(dopo)}`, 600) } });
}

async function ritorno(req, env) {
  const url = new URL(req.url);
  const [stato, dopo] = (cookie(req, 'accesso_stato') ?? '').split('|');
  if (url.searchParams.get('error')) return pagina('Accesso annullato', '<p><a href="/">Torna al catalogo</a></p>');
  if (!stato || stato !== url.searchParams.get('state')) return pagina('Accesso non riuscito', '<p>La richiesta è scaduta. <a href="/auth/login">Riprova</a>.</p>', 400);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ code: url.searchParams.get('code') ?? '', client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, redirect_uri: `${url.origin}/auth/callback`, grant_type: 'authorization_code' }),
  });
  const t = await r.json().catch(() => ({}));
  if (!t.id_token) return pagina('Accesso non riuscito', '<p>Google non ha risposto come previsto. <a href="/auth/login">Riprova</a>.</p>', 400);
  // il token arriva direttamente da Google (non dal browser): basta controllarne i campi
  const id = JSON.parse(new TextDecoder().decode(Uint8Array.from(daB64url(t.id_token.split('.')[1]), (c) => c.charCodeAt(0))));
  if (id.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com', 'https://accounts.google.com'].includes(id.iss) || !id.email || id.email_verified === false) {
    return pagina('Accesso non riuscito', '<p>Account Google non valido.</p>', 400);
  }
  return entra(env, { email: String(id.email).toLowerCase(), nome: id.name ?? '' }, decodeURIComponent(dopo || '%2Feditor%2F'));
}

async function entra(env, utente, dopo) {
  const { ruolo } = await (await chiediSala(env, 'entra', utente)).json();
  if (!ruolo) {
    return pagina('Richiesta inviata', `<p>L'indirizzo <strong>${utente.email.replace(/[<>&"]/g, '')}</strong> non è ancora tra quelli che possono modificare il catalogo.</p><p>Abbiamo avvisato i docenti: quando ti aggiungono, torna qui e accedi di nuovo.</p><p><a href="/">Torna al catalogo</a></p>`, 403);
  }
  const sessione = await firma(env, { ...utente, scade: Math.floor(Date.now() / 1000) + SETTE_GIORNI });
  const h = new Headers({ Location: dopo });
  h.append('Set-Cookie', imposta('sessione', sessione, SETTE_GIORNI));
  h.append('Set-Cookie', imposta('accesso_stato', '', 0));
  return new Response(null, { status: 302, headers: h });
}

// ---------------------------------------------------------------- editor
async function editor(req, env, url) {
  const utente = await verifica(env, cookie(req, 'sessione'));
  if (!utente) return Response.json({ errore: 'Devi accedere di nuovo', accedi: `/auth/login?dopo=${encodeURIComponent('/editor/')}` }, { status: 401 });
  if (req.method !== 'GET') {
    // solo dal nostro sito (protezione dalle richieste fatte da altri siti)
    const origine = req.headers.get('Origin');
    if (origine && origine !== url.origin) return Response.json({ errore: 'Richiesta non permessa' }, { status: 403 });
  }
  const azione = url.pathname.replace(/^\/api\/editor\//, '').replace(/\.json$/, '');
  if (!/^[a-z-]+$/.test(azione)) return Response.json({ errore: 'Non trovato' }, { status: 404 });
  return chiediSala(env, azione, { email: utente.email, nome: utente.nome }, { method: req.method, query: url.search, body: req.method === 'GET' ? undefined : req.body, headers: { 'Content-Type': req.headers.get('Content-Type') ?? 'application/json' } });
}

// file appena caricati: finché il sito non è ricostruito li prendiamo dalla sala d'attesa o da GitHub
async function media(req, env, url) {
  const percorso = `public${decodeURIComponent(url.pathname)}`;
  const r = await chiediSala(env, 'file-in-attesa', null, { query: `?percorso=${encodeURIComponent(percorso)}` });
  if (r.ok) return r;
  const g = await gh.fileGrezzo(env, percorso);
  if (g.ok) return new Response(g.body, { headers: { 'Content-Type': g.headers.get('Content-Type') ?? 'application/octet-stream', 'Cache-Control': 'no-store' } });
  return null;
}

async function nonTrovata(req, env, url) {
  const p = await env.ASSETS.fetch(new Request(`${url.origin}/404.html`));
  const h = new Headers(p.headers); h.set('X-Robots-Tag', 'noindex, nofollow');
  return new Response(p.body, { status: 404, headers: h });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/auth/login') return await login(req, env);
      if (url.pathname === '/auth/callback') return await ritorno(req, env);
      if (url.pathname === '/auth/logout') {
        return new Response(null, { status: 302, headers: { Location: '/', 'Set-Cookie': imposta('sessione', '', 0) } });
      }
      // solo per le prove sul computer (wrangler dev): entrare senza Google
      if (url.pathname === '/auth/prova' && env.PROVE_LOCALI === '1' && ['localhost', '127.0.0.1'].includes(url.hostname)) {
        return await entra(env, { email: String(url.searchParams.get('email') ?? '').toLowerCase(), nome: 'Prova' }, '/editor/');
      }
      if (url.pathname.startsWith('/api/editor/')) return await editor(req, env, url);
      if (url.pathname.startsWith('/media/') && req.method === 'GET') {
        const r = await media(req, env, url);
        if (r) return r;
      }
      return await nonTrovata(req, env, url);
    } catch (e) {
      console.log('errore', e?.stack ?? e);
      if (url.pathname.startsWith('/api/')) return Response.json({ errore: 'Errore del servizio: riprova tra poco' }, { status: 500 });
      return pagina('Qualcosa non ha funzionato', '<p>Riprova tra poco. <a href="/">Torna al catalogo</a></p>', 500);
    }
  },
};
