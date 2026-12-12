// Collegamento con GitHub: legge i contenuti, salva le modifiche (un commit alla volta),
// avvia la pubblicazione e ne legge lo stato. Usa il token GITHUB_TOKEN (segreto su Cloudflare).

const API = (env) => env.GITHUB_API ?? 'https://api.github.com';

async function chiama(env, percorso, { metodo = 'GET', corpo, accetta } = {}) {
  const r = await fetch(`${API(env)}${percorso}`, {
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
  return r;
}

async function gql(env, query, variables) {
  const r = await chiama(env, '/graphql', { metodo: 'POST', corpo: JSON.stringify({ query, variables }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) {
    const msg = j.errors?.map((e) => e.message).join('; ') ?? j.message ?? `GitHub ${r.status}`;
    const e = new Error(msg); e.github = j; throw e;
  }
  return j.data;
}

const parti = (env) => { const [o, n] = env.GITHUB_REPO.split('/'); return { o, n }; };
const RAMO = (env) => env.GITHUB_BRANCH ?? 'main';

// ultimo commit del ramo principale
export async function testa(env) {
  const { o, n } = parti(env);
  const d = await gql(env, `query($o:String!,$n:String!,$r:String!){repository(owner:$o,name:$n){ref(qualifiedName:$r){target{oid}}}}`, { o, n, r: `refs/heads/${RAMO(env)}` });
  return d.repository.ref.target.oid;
}

// tutti i contenuti (testo delle pagine) e l'elenco dei file caricati.
// Prima l'elenco dei file (leggero), poi i testi a gruppi: GitHub rifiuta (502) le richieste troppo pesanti.
// cache: testi già letti, per identificativo del file su GitHub (un file non cambiato non si rilegge)
export async function leggiBase(env, cache = { get: () => null, set: () => {} }) {
  const { o, n } = parti(env);
  const E = `entries{name oid}`;
  const q = `query($o:String!,$n:String!,$r:String!){repository(owner:$o,name:$n){ref(qualifiedName:$r){target{...on Commit{oid
    p:file(path:"src/content/progetti"){object{...on Tree{${E}}}}
    f:file(path:"src/content/fasi"){object{...on Tree{${E}}}}
    c:file(path:"src/content/catalogo"){object{...on Tree{${E}}}}
    m:file(path:"public/media"){object{...on Tree{entries{name object{...on Tree{entries{name type object{...on Tree{entries{name}}}}}}}}}}
  }}}}}`;
  const d = await gql(env, q, { o, n, r: `refs/heads/${RAMO(env)}` });
  const c = d.repository.ref.target;
  const voci = []; // { percorso, oid }
  for (const [chiave, col] of [['p', 'progetti'], ['f', 'fasi'], ['c', 'catalogo']]) {
    for (const e of c[chiave]?.object?.entries ?? []) if (e.name.endsWith('.md')) voci.push({ percorso: `src/content/${col}/${e.name}`, oid: e.oid });
  }
  const file = {};
  const mancanti = [];
  for (const v of voci) { const t = cache.get(v.oid); if (t != null) file[v.percorso] = t; else mancanti.push(v); }
  await leggiTesti(env, o, n, mancanti, file, cache);
  const media = [];
  // /media/<progetto>/<file> (importati dal vecchio sito) e /media/<progetto>/<cartella>/<file> (caricati dall'editor)
  for (const p of c.m?.object?.entries ?? []) for (const x of p.object?.entries ?? []) {
    if (x.type === 'blob') media.push(`/media/${p.name}/${x.name}`);
    else for (const f of x.object?.entries ?? []) media.push(`/media/${p.name}/${x.name}/${f.name}`);
  }
  return { oid: c.oid, file, media };
}

// testi a gruppi di 20; se GitHub non ce la fa, gruppi più piccoli
async function leggiTesti(env, o, n, voci, file, cache, gruppo = 20) {
  for (let i = 0; i < voci.length; i += gruppo) {
    const parte = voci.slice(i, i + gruppo);
    const q = `query($o:String!,$n:String!){repository(owner:$o,name:$n){${parte.map((v, j) => `b${j}:object(oid:"${v.oid}"){...on Blob{text isTruncated}}`).join(' ')}}}`;
    let d;
    try { d = await gql(env, q, { o, n }); }
    catch (e) {
      if (parte.length > 1 && /50[234]|timeout|timed out/i.test(e.message)) { await leggiTesti(env, o, n, parte, file, cache, Math.ceil(parte.length / 2)); continue; }
      throw e;
    }
    for (const [j, v] of parte.entries()) {
      const b = d.repository[`b${j}`];
      let testo = b?.text;
      if (testo == null || b.isTruncated) {
        // pagina molto lunga: la leggiamo da sola
        const r = await chiama(env, `/repos/${env.GITHUB_REPO}/git/blobs/${v.oid}`, { accetta: 'application/vnd.github.raw' });
        if (!r.ok) throw new Error(`GitHub ${r.status} leggendo ${v.percorso}`);
        testo = await r.text();
      }
      file[v.percorso] = testo;
      cache.set(v.oid, testo);
    }
  }
}

// un commit con tutte le modifiche in attesa (testo e file caricati, già in base64)
// expected: commit di partenza; se nel frattempo il ramo è cambiato GitHub rifiuta → errore "STALE"
export async function commit(env, { expected, aggiunte, eliminate, titolo }) {
  const corpo = `{"query":"mutation($i:CreateCommitOnBranchInput!){createCommitOnBranch(input:$i){commit{oid}}}","variables":{"i":{`
    + `"branch":{"repositoryNameWithOwner":${JSON.stringify(env.GITHUB_REPO)},"branchName":${JSON.stringify(RAMO(env))}},`
    + `"expectedHeadOid":${JSON.stringify(expected)},`
    + `"message":{"headline":${JSON.stringify(titolo)}},`
    + `"fileChanges":{"additions":[${aggiunte.map((a) => `{"path":${JSON.stringify(a.percorso)},"contents":"${a.b64}"}`).join(',')}],`
    + `"deletions":[${eliminate.map((p) => `{"path":${JSON.stringify(p)}}`).join(',')}]}}}}`;
  const r = await chiama(env, '/graphql', { metodo: 'POST', corpo });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errors) {
    const msg = j.errors?.map((e) => e.message).join('; ') ?? j.message ?? `GitHub ${r.status}`;
    const e = new Error(msg);
    e.superato = /expected|stale|not.*fast.forward|head/i.test(msg);
    throw e;
  }
  return j.data.createCommitOnBranch.commit.oid;
}

// pubblicazione: avvia subito il workflow e ne legge lo stato
const WORKFLOW = 'pubblica.yml';
export async function avviaPubblicazione(env) {
  const r = await chiama(env, `/repos/${env.GITHUB_REPO}/actions/workflows/${WORKFLOW}/dispatches`, { metodo: 'POST', corpo: JSON.stringify({ ref: RAMO(env) }) });
  if (!r.ok) throw new Error(`GitHub non ha avviato la pubblicazione (${r.status})`);
}

export async function statoPubblicazione(env) {
  const r = await chiama(env, `/repos/${env.GITHUB_REPO}/actions/workflows/${WORKFLOW}/runs?per_page=1&branch=${RAMO(env)}`);
  if (!r.ok) return null;
  const j = await r.json();
  const x = j.workflow_runs?.[0];
  if (!x) return null;
  // stato: queued / in_progress / completed (+ esito: success / failure / cancelled)
  return { stato: x.status, esito: x.conclusion, iniziata: x.run_started_at ?? x.created_at, aggiornata: x.updated_at, commit: x.head_sha, indirizzo: x.html_url };
}

// file caricato ma non ancora sul sito: lo leggiamo dal repository (pubblico)
export function fileGrezzo(env, percorso) {
  return fetch(`${env.GITHUB_RAW ?? 'https://raw.githubusercontent.com'}/${env.GITHUB_REPO}/${RAMO(env)}/${percorso.split('/').map(encodeURIComponent).join('/')}`);
}
