// Editor visivo: API locali per leggere e salvare le pagine.
// Funziona solo con `npm run dev` (server di sviluppo sul tuo computer).
// Online il salvataggio passerà da GitHub, tramite il servizio di accesso Google.
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { creaOperazioni, ID_OK } from './operazioni.mjs';
import { creaAccessi } from './accessi.mjs';

const RADICE = process.cwd();
const MEDIA = join(RADICE, 'public/media');
let ultimoSalvataggio = 0;
const IMMAGINI = new Set(['.webp', '.jpg', '.jpeg', '.png', '.gif', '.svg', '.avif']);

// archivio locale: i file del progetto sul computer
const archivio = {
  async leggi(rel) { const f = join(RADICE, rel); return existsSync(f) ? readFileSync(f, 'utf8') : null; },
  async scrivi(rel, testo) { ultimoSalvataggio = Date.now(); mkdirSync(dirname(join(RADICE, rel)), { recursive: true }); writeFileSync(join(RADICE, rel), testo); },
  async elimina(rel) { ultimoSalvataggio = Date.now(); rmSync(join(RADICE, rel), { force: true }); },
  async elenca(dir) { const d = join(RADICE, dir); return existsSync(d) ? readdirSync(d) : []; },
};
const op = creaOperazioni(archivio);

// elenco degli accessi: file locale, escluso dal repository (.gitignore)
const FILE_ACCESSI = join(RADICE, '.accessi', 'utenti.json');
const accessi = creaAccessi({
  async leggi() { return existsSync(FILE_ACCESSI) ? readFileSync(FILE_ACCESSI, 'utf8') : null; },
  async scrivi(t) { mkdirSync(dirname(FILE_ACCESSI), { recursive: true }); writeFileSync(FILE_ACCESSI, t); },
});
// in locale chi usa il CMS è il proprietario del computer: admin
const IO = { email: '', nome: 'In locale', ruolo: 'admin' };

function elencoMedia(progetto) {
  if (!ID_OK.test(progetto)) return [];
  const base = join(MEDIA, progetto);
  if (!existsSync(base)) return [];
  const out = [];
  const giro = (dir, rel) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      const s = statSync(p);
      if (s.isDirectory()) giro(p, `${rel}${n}/`);
      else if (IMMAGINI.has(extname(n).toLowerCase())) out.push({ percorso: `/media/${progetto}/${rel}${n}`, data: s.mtimeMs });
    }
  };
  giro(base, '');
  return out.sort((a, b) => b.data - a.data);
}

// file caricati: immagini (WebP fino a 1920 px), anteprime 800 × 700, font, materiali da scaricare
const DOCUMENTI = new Set(['.pdf', '.zip', '.ppt', '.pptx', '.key', '.doc', '.docx', '.xls', '.xlsx', '.odt', '.odp', '.ods', '.txt', '.csv', '.mp3', '.mp4', '.mov', '.fig', '.ai', '.psd', '.indd', '.epub']);
const FONT = new Set(['.woff2', '.woff', '.ttf', '.otf']);
const MAX_FILE = 20 * 1024 * 1024;
async function salvaImmagine(progetto, nome, buffer, uso) {
  if (!ID_OK.test(progetto)) throw new Error('Progetto non valido');
  const est = extname(nome).toLowerCase();
  const immagine = IMMAGINI.has(est) || est === '.heic';
  if (uso === 'file') { if (!DOCUMENTI.has(est) && !immagine) throw new Error(`I file ${est || 'senza estensione'} non si possono caricare`); }
  else if (!immagine && !FONT.has(est)) throw new Error('Qui si possono caricare solo immagini e font');
  if (buffer.length > MAX_FILE) throw new Error(`Il file pesa ${(buffer.length / 1048576).toFixed(1)} MB: il massimo è 20 MB`);
  const cartella = uso === 'file' ? 'file' : uso === 'anteprima' ? 'anteprima' : 'caricate';
  const dir = join(MEDIA, progetto, cartella);
  mkdirSync(dir, { recursive: true });
  const base = (nome.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'file').slice(0, 60);
  let dati = buffer, fine = est;
  if (uso !== 'file' && ['.jpg', '.jpeg', '.png', '.webp', '.avif', '.heic'].includes(est)) {
    try {
      const sharp = (await import('sharp')).default;
      const img = sharp(buffer).rotate();
      // anteprima delle schede: sempre 800 × 700, ritagliata sulla parte più interessante
      dati = await (uso === 'anteprima' ? img.resize(800, 700, { fit: 'cover', position: 'attention' }) : img.resize({ width: 1920, withoutEnlargement: true })).webp({ quality: 82 }).toBuffer();
      fine = '.webp';
    } catch { /* senza sharp salviamo l'originale */ }
  }
  let n = `${base}${fine}`, i = 2;
  while (existsSync(join(dir, n))) n = `${base}-${i++}${fine}`;
  writeFileSync(join(dir, n), dati);
  return { percorso: `/media/${progetto}/${cartella}/${n}`, peso: dati.length };
}

const corpoRichiesta = (req) => new Promise((ok, ko) => {
  const parti = [];
  req.on('data', (c) => parti.push(c));
  req.on('end', () => ok(Buffer.concat(parti)));
  req.on('error', ko);
});

async function gestisci(req, res) {
  const url = new URL(req.url, 'http://x');
  // gli indirizzi finiscono in .json: senza estensione Astro li scarterebbe (trailingSlash)
  url.pathname = url.pathname.replace(/\.json$/, '');
  const rispondi = (dati, stato = 200) => {
    res.statusCode = stato;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify(dati));
  };
  try {
    const q = Object.fromEntries(url.searchParams);
    if (url.pathname === '/api/editor/media') return rispondi(elencoMedia(q.p ?? ''));

    if (url.pathname === '/api/editor/carica' && req.method === 'POST') {
      const buf = await corpoRichiesta(req);
      return rispondi(await salvaImmagine(q.p ?? '', q.nome ?? 'immagine', buf, q.uso ?? ''));
    }

    if (url.pathname.startsWith('/api/editor/accessi') && IO.ruolo !== 'admin') throw new Error('Solo per admin');
    const json = async () => JSON.parse((await corpoRichiesta(req)).toString('utf8') || '{}');
    const post = req.method === 'POST';
    switch (url.pathname) {
      case '/api/editor/io': return rispondi(IO);
      case '/api/editor/accessi': if (IO.ruolo !== 'admin') throw new Error('Solo per admin'); return rispondi(await accessi.leggi());
      case '/api/editor/catalogo': return rispondi(await op.catalogo());
      case '/api/editor/progetto': return rispondi(await op.progetto(q.id));
      case '/api/editor/pagina':
        if (!post) return rispondi(await op.pagina(q.c, q.id));
        await op.salvaPagina(q.c, q.id, await json()); return rispondi({ ok: true });
    }
    if (post) {
      const b = await json();
      switch (url.pathname) {
        case '/api/editor/nuova': return rispondi(await op.nuovaPagina(b));
        case '/api/editor/struttura': await op.salvaStruttura(b.progetto, b.voci); return rispondi({ ok: true });
        case '/api/editor/impostazioni': await op.salvaProgetto(b.progetto, b); return rispondi({ ok: true });
        case '/api/editor/elimina': return rispondi(await op.elimina(b.c, b.id));
        case '/api/editor/nuovo-corso': return rispondi(await op.nuovoCorso(b));
        case '/api/editor/nuovo-anno': return rispondi(await op.nuovoAnno(b));
        case '/api/editor/rinomina': await op.rinomina(b.c, b.id, b.titolo); return rispondi({ ok: true });
        case '/api/editor/abstract': await op.abstract(b.id, b.testo, b.docenti); return rispondi({ ok: true });
        case '/api/editor/riordina': await op.riordina(b.c, b.ids, b.da); return rispondi({ ok: true });
        case '/api/editor/nuova-pagina-libera': return rispondi(await op.nuovaPaginaLibera(b));
        case '/api/editor/accessi-aggiungi': return rispondi(await accessi.aggiungi(b));
        case '/api/editor/accessi-modifica': await accessi.modifica(b); return rispondi({ ok: true });
        case '/api/editor/accessi-rimuovi': await accessi.rimuovi(b); return rispondi({ ok: true });
        case '/api/editor/progetti-ordine': await op.riordina('progetti', b.ids); return rispondi({ ok: true });
        case '/api/editor/sposta-progetto': await op.salvaProgetto(b.progetto, { anno: b.anno }); return rispondi({ ok: true });
        case '/api/editor/visibilita': await op.visibilita(b.c, b.id, b.nascosta); return rispondi({ ok: true });
        case '/api/editor/identita': await op.salvaIdentita(b.progetto, b.identita); return rispondi({ ok: true });
      }
    }

    rispondi({ errore: 'Non trovato' }, 404);
  } catch (e) {
    rispondi({ errore: String(e?.message ?? e) }, 400);
  }
}

export default function editorLocale() {
  // plugin di Vite "pre": le richieste /api/editor/*.json arrivano qui prima che Astro cerchi una pagina
  const plugin = {
    name: 'editor-locale',
    enforce: 'pre',
    apply: 'serve',
    configureServer(server) {
      // Dopo un salvataggio Astro ricarica tutte le schede aperte: all'editor non serve
      // (perderesti la cronologia annulla/ripeti), quindi saltiamo quel ricaricamento.
      for (const canale of [server.ws, server.hot, server.environments?.client?.hot]) {
        if (!canale?.send || canale.__editor) continue;
        const invia = canale.send.bind(canale);
        canale.send = (...a) => {
          const msg = typeof a[0] === 'string' ? { type: a[0] } : a[0];
          if (msg?.type === 'full-reload' && Date.now() - ultimoSalvataggio < 4000) return invia({ type: 'custom', event: 'catalogo:aggiornato' });
          return invia(...a);
        };
        canale.__editor = true;
      }
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith('/api/editor/')) gestisci(req, res);
        else next();
      });
    },
  };
  return {
    name: 'editor-locale',
    hooks: {
      'astro:config:setup': ({ updateConfig, command }) => {
        if (command === 'dev') updateConfig({ vite: { plugins: [plugin] } });
      },
    },
  };
}
