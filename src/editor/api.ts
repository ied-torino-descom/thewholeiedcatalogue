// Chiamate al server dell'editor (in locale: integrations/editor-locale.mjs)
export async function chiedi<T = any>(nome: string, dati?: any, query = ''): Promise<T> {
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

// chi sta usando il CMS (in locale: admin)
export type Io = { email: string; nome: string; ruolo: 'studente' | 'editor' | 'admin' };
let ioPromessa: Promise<Io> | null = null;
export const chiEntra = () => (ioPromessa ??= chiedi<Io>('io').catch(() => ({ email: '', nome: '', ruolo: 'studente' as const })));
