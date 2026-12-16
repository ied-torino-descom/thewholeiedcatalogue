// Editor online: le operazioni sulle pagine girano qui nel browser.
// Il servizio online (worker) dà i contenuti e riceve le modifiche, controllando chi può cambiare cosa.
// In locale (npm run dev) questo file non si usa: fa tutto integrations/editor-locale.mjs.
// @ts-ignore modulo JavaScript condiviso con la versione locale
import { creaOperazioni } from '../../integrations/operazioni.mjs';

export const ONLINE = import.meta.env.PUBLIC_EDITOR_ONLINE === '1' && !import.meta.env.DEV;

type Base = { oid: string; file: Record<string, string>; media: string[] };
type Modifica = { percorso: string; tipo: 'testo' | 'file' | 'via'; testo?: string; quando: number };

class ErroreAccesso extends Error { accedi = ''; }

// "biglietto" di ogni salvataggio: serve all'indicatore "Pubblicazione in corso" (Pubblicazione.tsx)
export const CHIAVE_BIGLIETTO = 'cms-biglietto';
export const EVENTO_SALVATO = 'cms-salvato';
export const leggiBiglietto = () => { try { return Number(localStorage.getItem(CHIAVE_BIGLIETTO) ?? 0); } catch { return 0; } };
function nuovoBiglietto(b?: number) {
  if (!b) return;
  try { localStorage.setItem(CHIAVE_BIGLIETTO, String(Math.max(b, leggiBiglietto()))); } catch { /* niente */ }
  window.dispatchEvent(new Event(EVENTO_SALVATO));
}

async function server<T = any>(nome: string, init: RequestInit = {}, query = ''): Promise<T> {
  const r = await fetch(`/api/editor/${nome}.json${query}`, { credentials: 'same-origin', ...init });
  let j: any = null;
  try { j = await r.json(); } catch { /* risposta vuota */ }
  if (r.status === 401 && j?.accedi) { window.location.href = j.accedi; const e = new ErroreAccesso('Devi accedere di nuovo'); e.accedi = j.accedi; throw e; }
  if (!r.ok) throw new Error(j?.errore ?? 'Il servizio dell\'editor non risponde: controlla la connessione e riprova');
  return j as T;
}
const invia = (nome: string, dati: any) => server(nome, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dati) });

// ---------------------------------------------------------------- contenuti in memoria
let stato: Promise<{ file: Map<string, string>; media: { percorso: string; data: number }[] }> | null = null;
function contenuti() {
  return (stato ??= server<{ base: Base; modifiche: Modifica[] }>('archivio').then(({ base, modifiche }) => {
    const file = new Map(Object.entries(base.file));
    const media = new Map(base.media.map((p) => [p, 0]));
    for (const m of modifiche) {
      if (m.percorso.startsWith('public/media/')) { const p = m.percorso.slice(6); if (m.tipo === 'via') media.delete(p); else media.set(p, m.quando); }
      else if (m.tipo === 'via') file.delete(m.percorso);
      else if (m.tipo === 'testo') file.set(m.percorso, m.testo ?? '');
    }
    return { file, media: [...media].map(([percorso, data]) => ({ percorso, data })) };
  }).catch((e) => { stato = null; throw e; }));
}

// esegue un'operazione: legge dai contenuti in memoria, raccoglie le scritture e le manda in un colpo solo
async function esegui<T>(fn: (op: any) => Promise<T>): Promise<T> {
  const { file } = await contenuti();
  const scritture = new Map<string, string | null>();
  const archivio = {
    async leggi(p: string) { return scritture.has(p) ? scritture.get(p) : (file.get(p) ?? null); },
    async scrivi(p: string, t: string) { scritture.set(p, t); },
    async elimina(p: string) { scritture.set(p, null); },
    async elenca(dir: string) {
      const nomi = new Set<string>();
      for (const p of [...file.keys(), ...scritture.keys()]) if (p.startsWith(`${dir}/`) && !p.slice(dir.length + 1).includes('/')) nomi.add(p.slice(dir.length + 1));
      for (const [p, t] of scritture) if (t === null) nomi.delete(p.slice(dir.length + 1));
      return [...nomi];
    },
  };
  const risultato = await fn(creaOperazioni(archivio));
  if (scritture.size) {
    const r = await invia('scrivi', { modifiche: Object.fromEntries(scritture) });
    nuovoBiglietto(r?.biglietto);
    for (const [p, t] of scritture) { if (t === null) file.delete(p); else file.set(p, t); }
  }
  return risultato;
}

// ---------------------------------------------------------------- le stesse richieste della versione locale
export async function chiediOnline(nome: string, dati: any, query: string): Promise<any> {
  const q = Object.fromEntries(new URLSearchParams(query));
  switch (nome) {
    case 'io': case 'accessi': case 'stato': case 'pubblicato': return server(nome, {}, query);
    case 'accessi-aggiungi': case 'accessi-modifica': case 'accessi-rimuovi': case 'pubblica': return invia(nome, dati ?? {});
    case 'catalogo': return esegui((op) => op.catalogo());
    case 'progetto': return esegui((op) => op.progetto(q.id));
    case 'pagina':
      if (dati === undefined) return esegui((op) => op.pagina(q.c, q.id));
      await esegui((op) => op.salvaPagina(q.c, q.id, dati)); return { ok: true };
  }
  const b = dati ?? {};
  switch (nome) {
    case 'nuova': return esegui((op) => op.nuovaPagina(b));
    case 'struttura': await esegui((op) => op.salvaStruttura(b.progetto, b.voci)); return { ok: true };
    case 'impostazioni': await esegui((op) => op.salvaProgetto(b.progetto, b)); return { ok: true };
    case 'elimina': return esegui((op) => op.elimina(b.c, b.id));
    case 'nuovo-corso': return esegui((op) => op.nuovoCorso(b));
    case 'nuovo-anno': return esegui((op) => op.nuovoAnno(b));
    case 'rinomina': await esegui((op) => op.rinomina(b.c, b.id, b.titolo)); return { ok: true };
    case 'abstract': await esegui((op) => op.abstract(b.id, b.testo, b.docenti)); return { ok: true };
    case 'riordina': await esegui((op) => op.riordina(b.c, b.ids, b.da)); return { ok: true };
    case 'nuova-pagina-libera': return esegui((op) => op.nuovaPaginaLibera(b));
    case 'progetti-ordine': await esegui((op) => op.riordina('progetti', b.ids)); return { ok: true };
    case 'sposta-progetto': await esegui((op) => op.salvaProgetto(b.progetto, { anno: b.anno })); return { ok: true };
    case 'visibilita': await esegui((op) => op.visibilita(b.c, b.id, b.nascosta)); return { ok: true };
    case 'identita': await esegui((op) => op.salvaIdentita(b.progetto, b.identita)); return { ok: true };
  }
  throw new Error('Operazione sconosciuta');
}

export async function mediaOnline(progetto: string) {
  const { media } = await contenuti();
  return media.filter((m) => m.percorso.startsWith(`/media/${progetto}/`) && /\.(webp|jpe?g|png|gif|svg|avif)$/i.test(m.percorso))
    .sort((a, b) => b.data - a.data || b.percorso.localeCompare(a.percorso));
}

// ---------------------------------------------------------------- file caricati
// le immagini si rimpiccioliscono qui (WebP, massimo 1920 px; anteprime 800 × 700) prima di partire
async function rimpicciolisci(file: File, uso: string): Promise<{ dati: Blob; nome: string }> {
  const est = (file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase();
  if (uso === 'file' || !['.jpg', '.jpeg', '.png', '.webp', '.avif', '.heic', '.heif'].includes(est)) return { dati: file, nome: file.name };
  let img: ImageBitmap;
  try { img = await createImageBitmap(file, { imageOrientation: 'from-image' } as any); }
  catch { throw new Error(est === '.heic' || est === '.heif' ? 'Le foto HEIC dell\'iPhone si caricano solo da Safari. Da qui esportale prima in JPG.' : 'Questa immagine non si riesce ad aprire'); }
  let [w, h, sx, sy, sw, sh] = [img.width, img.height, 0, 0, img.width, img.height];
  if (uso === 'anteprima') {
    // ritaglio al centro, sempre 800 × 700
    const r = 800 / 700;
    if (sw / sh > r) { sw = Math.round(sh * r); sx = Math.round((img.width - sw) / 2); } else { sh = Math.round(sw / r); sy = Math.round((img.height - sh) / 2); }
    [w, h] = [800, 700];
  } else if (w > 1920) { h = Math.round(h * 1920 / w); w = 1920; }
  const tela = document.createElement('canvas');
  tela.width = w; tela.height = h;
  tela.getContext('2d')!.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
  const dati = await new Promise<Blob | null>((ok) => tela.toBlob(ok, 'image/webp', 0.82));
  if (!dati || dati.type !== 'image/webp') return { dati: file, nome: file.name }; // browser senza WebP: va l'originale
  return { dati, nome: file.name.replace(/\.[^.]+$/, '.webp') };
}

const inBase64 = (b: Blob) => new Promise<string>((ok, ko) => {
  const r = new FileReader();
  r.onload = () => ok(String(r.result).replace(/^data:[^,]*,/, ''));
  r.onerror = () => ko(new Error('Non riesco a leggere il file'));
  r.readAsDataURL(b);
});

export async function caricaOnline(file: File, progetto: string, uso: string): Promise<{ percorso: string; peso: number }> {
  const { dati, nome } = await rimpicciolisci(file, uso);
  if (dati.size > 20 * 1024 * 1024) throw new Error(`Il file pesa ${(dati.size / 1048576).toFixed(1)} MB: il massimo è 20 MB`);
  const b64 = await inBase64(dati);
  const q = `?p=${encodeURIComponent(progetto)}&nome=${encodeURIComponent(nome)}&uso=${encodeURIComponent(uso)}&peso=${dati.size}`;
  const r = await server<{ percorso: string; peso: number; biglietto?: number }>('carica', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: b64 }, q);
  (await contenuti()).media.unshift({ percorso: r.percorso, data: Date.now() });
  nuovoBiglietto(r.biglietto);
  return r;
}
