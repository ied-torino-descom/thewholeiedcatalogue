// Collegamento con GitHub: legge i contenuti, salva le modifiche (un commit alla volta),
// avvia la pubblicazione e ne legge lo stato. Usa il token GITHUB_TOKEN (segreto su Cloudflare).
// GitHub a volte risponde 502/503/504 (troppo lento): ogni richiesta si riprova da sola fino a 3 volte.

const API = (env) => env.GITHUB_API ?? 'https://api.github.com';
const RAMO = (env) => env.GITHUB_BRANCH ?? 'main';
const parti = (env) => { const [o, n] = env.GITHUB_REPO.split('/'); return { o, n }; };
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
const temporaneo = (s) => s === 502 || s === 503 || s === 504;

class ErroreGitHub extends Error {
  constructor(cosa, stato, dettaglio = '') {
    super(`GitHub non risponde (${cosa}, ${stato})${dettaglio ? `: ${dettaglio}` : ''}`);
    this.stato = stato;
    this.temporaneo = temporaneo(stato);
  }
}

async function chiama(env, percorso, { metodo = 'GET', corpo, accetta, cosa = percorso, tentativi = 3 } = {}) {
  for (let i = 1; ; i++) {
    let r;
    try {
      r = await fetch(`${API(env)}${percorso}`, {
        method: metodo,
        headers: {
          Authorization: `Bearer ${env.GITHUB_TOKEN}`,
          Accept: accetta ?? 'application/vnd.github+json',
          'User-Agent': 'thewholeiedcatalogue',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(corpo ? { 'Content-Type': 'application/json' } : {}),
        },
        body: corpo,
      });
    } catch (e) {
      if (i < tentativi) { await pausa(600 * i * i); continue; }
      throw new ErroreGitHub(cosa, 'rete', e.message);
    }
    if (temporaneo(r.status) && i < tentativi) { console.log(`GitHub ${r.status} (${cosa}), riprovo`); await pausa(600 * i * i); continue; }
    return r;
  }
}

async function json(env, percorso, opzioni = {}) {
  const r = await chiama(env, percorso, opzioni);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroreGitHub(opzioni.cosa ?? percorso, r.status, j.message ?? '');
  return j;
}

async function gql(env, query, variables, cosa = 'graphql', tentativi = 3) {
  const r = await chiama(env, '/graphql', { metodo: 'POST', corpo: JSON.stringify({ query, variables }), cosa, tentativi });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroreGitHub(cosa, r.status, j.message ?? '');
  if (j.errors) { const e = new Error(j.errors.map((x) => x.message).join('; ')); e.github = j; throw e; }
  return j.data;
}

// ultimo commit del ramo principale
export async function testa(env) {
  const j = await json(env, `/repos/${env.GITHUB_REPO}/git/ref/heads/${RAMO(env)}`, { cosa: 'ultimo commit' });
  return j.object.sha;
}

// tutti i contenuti (testo delle pagine) e l'elenco dei file caricati.
// 1) elenco di tutti i file del repository (una richiesta leggera)
// 2) testi delle pagine a gruppi; quelli già letti (cache, per identificativo del file) non si rileggono
export async function leggiBase(env, cache = { get: () => null, set: () => {} }) {
  const oid = await testa(env);
  const albero = await json(env, `/repos/${env.GITHUB_REPO}/git/trees/${oid}?recursive=1`, { cosa: 'elenco dei file' });
  const voci = []; const media = [];
  for (const e of albero.tree ?? []) {
    if (e.type !== 'blob') continue;
    if (/^src\/content\/(progetti|fasi|catalogo)\/[^/]+\.md$/.test(e.path)) voci.push({ percorso: e.path, oid: e.sha });
    else if (e.path.startsWith('public/media/')) media.push(e.path.slice(6));
  }
  if (albero.truncated) console.log('elenco dei file incompleto (repository molto grande)');
  const file = {}; const mancanti = [];
  for (const v of voci) { const t = cache.get(v.oid); if (t != null) file[v.percorso] = t; else mancanti.push(v); }
  await leggiTesti(env, mancanti, file, cache);
  return { oid, file, media };
}

// testi a gruppi di 15; se GitHub non ce la fa, gruppi più piccoli
async function leggiTesti(env, voci, file, cache, gruppo = 15) {
  const { o, n } = parti(env);
  for (let i = 0; i < voci.length; i += gruppo) {
    const parte = voci.slice(i, i + gruppo);
    const q = `query($o:String!,$n:String!){repository(owner:$o,name:$n){${parte.map((v, j) => `b${j}:object(oid:"${v.oid}"){...on Blob{text isTruncated}}`).join(' ')}}}`;
    let d;
    try { d = await gql(env, q, { o, n }, 'testi delle pagine', parte.length > 1 ? 1 : 3); }
    catch (e) {
      if (parte.length > 1 && e.temporaneo) { await leggiTesti(env, parte, file, cache, Math.ceil(parte.length / 2)); continue; }
      throw e;
    }
    for (const [j, v] of parte.entries()) {
      const b = d.repository[`b${j}`];
      let testo = b?.text;
      if (testo == null || b.isTruncated) {
        // pagina molto lunga: la leggiamo da sola
        const r = await chiama(env, `/repos/${env.GITHUB_REPO}/git/blobs/${v.oid}`, { accetta: 'application/vnd.github.raw', cosa: v.percorso });
        if (!r.ok) throw new ErroreGitHub(v.percorso, r.status);
        testo = await r.text();
      }
      file[v.percorso] = testo;
      cache.set(v.oid, testo);
    }
  }
}

// ---------------------------------------------------------------- salvataggio
// un commit con le modifiche in attesa (testo e file caricati, già in base64).
// expected: commit di partenza; se nel frattempo il ramo è cambiato → errore con .superato
export async function commit(env, dati) {
  try { return await commitGraphQL(env, dati); }
  catch (e) {
    // GitHub non ce la fa con questo commit (di solito: file grandi): strada alternativa, un file alla volta
    if (e.temporaneo) { console.log('commit GraphQL non riuscito, uso la strada alternativa'); return commitREST(env, dati); }
    throw e;
  }
}

async function commitGraphQL(env, { expected, aggiunte, eliminate, titolo }) {
  const corpo = `{"query":"mutation($i:CreateCommitOnBranchInput!){createCommitOnBranch(input:$i){commit{oid}}}","variables":{"i":{`
    + `"branch":{"repositoryNameWithOwner":${JSON.stringify(env.GITHUB_REPO)},"branchName":${JSON.stringify(RAMO(env))}},`
    + `"expectedHeadOid":${JSON.stringify(expected)},`
    + `"message":{"headline":${JSON.stringify(titolo)}},`
    + `"fileChanges":{"additions":[${aggiunte.map((a) => `{"path":${JSON.stringify(a.percorso)},"contents":"${a.b64}"}`).join(',')}],`
    + `"deletions":[${eliminate.map((p) => `{"path":${JSON.stringify(p)}}`).join(',')}]}}}}`;
  // una sola prova: se GitHub è lento ma il commit è andato, riprovare creerebbe confusione
  const r = await chiama(env, '/graphql', { metodo: 'POST', corpo, cosa: 'salvataggio', tentativi: 1 });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErroreGitHub('salvataggio', r.status, j.message ?? '');
  if (j.errors) {
    const msg = j.errors.map((x) => x.message).join('; ');
    const e = new Error(msg);
    e.superato = /expected|stale|not.*fast.forward|head/i.test(msg);
    throw e;
  }
  return j.data.createCommitOnBranch.commit.oid;
}

async function commitREST(env, { expected, aggiunte, eliminate, titolo }) {
  const R = `/repos/${env.GITHUB_REPO}/git`;
  const voci = [];
  for (const a of aggiunte) {
    const b = await json(env, `${R}/blobs`, { metodo: 'POST', corpo: `{"encoding":"base64","content":"${a.b64}"}`, cosa: a.percorso });
    voci.push({ path: a.percorso, mode: '100644', type: 'blob', sha: b.sha });
  }
  for (const p of eliminate) voci.push({ path: p, mode: '100644', type: 'blob', sha: null });
  const partenza = await json(env, `${R}/commits/${expected}`, { cosa: 'commit di partenza' });
  const albero = await json(env, `${R}/trees`, { metodo: 'POST', corpo: JSON.stringify({ base_tree: partenza.tree.sha, tree: voci }), cosa: 'albero' });
  const c = await json(env, `${R}/commits`, { metodo: 'POST', corpo: JSON.stringify({ message: titolo, tree: albero.sha, parents: [expected] }), cosa: 'commit' });
  const r = await chiama(env, `${R}/refs/heads/${RAMO(env)}`, { metodo: 'PATCH', corpo: JSON.stringify({ sha: c.sha, force: false }), cosa: 'aggiornamento del ramo' });
  if (r.status === 422) { const e = new Error('Il ramo è cambiato nel frattempo'); e.superato = true; throw e; }
  if (!r.ok) throw new ErroreGitHub('aggiornamento del ramo', r.status);
  return c.sha;
}

// ---------------------------------------------------------------- pubblicazione
const WORKFLOW = 'pubblica.yml';
export async function avviaPubblicazione(env) {
  const r = await chiama(env, `/repos/${env.GITHUB_REPO}/actions/workflows/${WORKFLOW}/dispatches`, { metodo: 'POST', corpo: JSON.stringify({ ref: RAMO(env) }), cosa: 'avvio pubblicazione' });
  if (!r.ok) throw new ErroreGitHub('avvio pubblicazione', r.status);
}

// ultime costruzioni del sito, la più recente per prima
// stato: queued / in_progress / completed (+ esito: success / failure / cancelled)
export async function ultimePubblicazioni(env) {
  const j = await json(env, `/repos/${env.GITHUB_REPO}/actions/workflows/${WORKFLOW}/runs?per_page=10&branch=${RAMO(env)}`, { cosa: 'stato pubblicazione' });
  return (j.workflow_runs ?? []).map((x) => ({ stato: x.status, esito: x.conclusion, creata: x.created_at, iniziata: x.run_started_at ?? x.created_at, aggiornata: x.updated_at, commit: x.head_sha, indirizzo: x.html_url }));
}

// file caricato ma non ancora sul sito: lo leggiamo dal repository (pubblico)
export function fileGrezzo(env, percorso) {
  return fetch(`${env.GITHUB_RAW ?? 'https://raw.githubusercontent.com'}/${env.GITHUB_REPO}/${RAMO(env)}/${percorso.split('/').map(encodeURIComponent).join('/')}`);
}
