// Chiamate al server dell'editor.
// In locale: integrations/editor-locale.mjs. Online: le operazioni girano nel browser (online.ts).
import { ONLINE, chiediOnline, caricaOnline, mediaOnline } from './online';
export { ONLINE };

export async function chiedi<T = any>(nome: string, dati?: any, query = ''): Promise<T> {
  if (ONLINE) return chiediOnline(nome, dati, query);
  const r = await fetch(`/api/editor/${nome}.json${query}`, dati === undefined ? undefined : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dati),
  });
  let j: any = null;
  try { j = await r.json(); } catch { /* risposta vuota */ }
  if (!r.ok) throw new Error(j?.errore ?? 'Il server dell\'editor non risponde. Il sito è avviato con npm run dev?');
  return j as T;
}

export const vai = (q: string) => { window.location.href = `/editor/${q}`; };

export async function creaPagina(dati: Record<string, string | undefined>) {
  const j = await chiedi<{ col: string; id: string }>('nuova', dati);
  vai(`?pagina=${j.col}/${j.id}`);
}

// file caricati: immagini, anteprime (uso 'anteprima'), materiali da scaricare (uso 'file'), font
export async function carica(file: File, progetto: string, uso = ''): Promise<{ percorso: string; peso: number }> {
  if (ONLINE) return caricaOnline(file, progetto, uso);
  const r = await fetch(`/api/editor/carica.json?p=${encodeURIComponent(progetto)}&nome=${encodeURIComponent(file.name)}${uso ? `&uso=${uso}` : ''}`, { method: 'POST', body: file });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.errore ?? 'Caricamento non riuscito');
  return j;
}

// immagini già caricate in un progetto (le più recenti prima)
export async function elencoMedia(progetto: string): Promise<{ percorso: string; data: number }[]> {
  if (ONLINE) return mediaOnline(progetto);
  return fetch(`/api/editor/media.json?p=${encodeURIComponent(progetto)}`).then((r) => r.json());
}

// chi sta usando il CMS (in locale: admin)
export type Io = { email: string; nome: string; ruolo: 'studente' | 'editor' | 'admin'; online?: boolean };
let ioPromessa: Promise<Io> | null = null;
export const chiEntra = () => (ioPromessa ??= chiedi<Io>('io').catch(() => ({ email: '', nome: '', ruolo: 'studente' as const })));
