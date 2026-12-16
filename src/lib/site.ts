import { getCollection, type CollectionEntry } from 'astro:content';

export type Nodo = {
  id: string;
  titolo: string;
  url: string | null;          // null = voce di solo menu senza pagina
  ordine: number;
  tipo: 'catalogo' | 'progetto' | 'fase';
  figli: Nodo[];
  progetto?: string;
  copertina?: string;
  nascosto?: boolean;          // non compare nel menu laterale
  genere?: string;             // pagine del catalogo: corso, anno, sezione, pagina
};

const BASE = (import.meta.env.BASE_URL || '/').replace(/\/$/, '');
export const href = (p: string) => (p.startsWith('/') ? BASE + p : p);

// gli anni accademici sono sezioni della pagina del corso
export const urlCatalogo = (e: CollectionEntry<'catalogo'>) =>
  e.id === 'home-page' ? '/' : e.data.tipo_pagina === 'anno' && e.data.genitore ? `/${e.data.genitore}/#${e.id}` : `/${e.id}/`;
export const urlProgetto = (id: string) => `/progetti/${id}/`;
export const urlFase = (progetto: string, id: string) => `/progetti/${progetto}/${id}/`;

let cache: { radici: Nodo[]; perId: Map<string, Nodo>; genitore: Map<string, Nodo | null> } | null = null;

export async function albero() {
  if (cache) return cache;
  const [cat, prog, fasi] = await Promise.all([
    getCollection('catalogo'), getCollection('progetti'), getCollection('fasi'),
  ]);
  const perId = new Map<string, Nodo>();
  const genitore = new Map<string, Nodo | null>();
  const key = (t: string, id: string) => `${t}:${id}`;

  for (const e of cat)
    perId.set(key('catalogo', e.id), { id: e.id, titolo: e.data.titolo, url: urlCatalogo(e), ordine: e.data.ordine, tipo: 'catalogo', figli: [], copertina: e.data.copertina, nascosto: e.data.nascosta_menu, genere: e.data.tipo_pagina });
  for (const e of prog)
    perId.set(key('progetto', e.id), { id: e.id, titolo: e.data.titolo, url: urlProgetto(e.id), ordine: e.data.ordine, tipo: 'progetto', figli: [], progetto: e.id, copertina: e.data.anteprima ?? e.data.copertina, nascosto: e.data.nascosta_menu });
  for (const e of fasi)
    perId.set(key('fase', e.id), { id: e.id, titolo: e.data.titolo, url: urlFase(e.data.progetto, e.id), ordine: e.data.ordine, tipo: 'fase', figli: [], progetto: e.data.progetto, copertina: e.data.copertina });  // le pagine dei progetti sono sempre visibili

  const radici: Nodo[] = [];
  const attacca = (figlio: Nodo, padre?: Nodo) => {
    genitore.set(key(figlio.tipo, figlio.id), padre ?? null);
    if (padre) padre.figli.push(figlio); else radici.push(figlio);
  };
  for (const e of cat) attacca(perId.get(key('catalogo', e.id))!, e.data.genitore ? perId.get(key('catalogo', e.data.genitore)) : undefined);
  for (const e of prog) attacca(perId.get(key('progetto', e.id))!, perId.get(key('catalogo', e.data.anno)));
  for (const e of fasi)
    attacca(perId.get(key('fase', e.id))!, e.data.sotto ? perId.get(key('fase', e.data.sotto)) : perId.get(key('progetto', e.data.progetto)));

  const ordina = (l: Nodo[]) => { l.sort((a, b) => a.ordine - b.ordine); l.forEach(n => ordina(n.figli)); };
  ordina(radici);
  // le voci senza copertina (es. "2025/26") prendono quella del primo contenuto che ne ha una
  const copertina = (n: Nodo): string | undefined => {
    if (!n.copertina) for (const f of n.figli) { const c = copertina(f); if (c) { n.copertina = c; break; } }
    return n.copertina;
  };
  radici.forEach(copertina);
  // la home sempre in cima
  radici.sort((a, b) => (a.id === 'home-page' ? -1 : b.id === 'home-page' ? 1 : 0));
  cache = { radici, perId, genitore };
  return cache;
}

/** Percorso di antenati (per evidenziare il menu e per le briciole) */
export async function antenati(tipo: Nodo['tipo'], id: string) {
  const { genitore } = await albero();
  const out: Nodo[] = [];
  let k = `${tipo}:${id}`;
  let p = genitore.get(k);
  while (p) { out.unshift(p); k = `${p.tipo}:${p.id}`; p = genitore.get(k); }
  return out;
}

/** Fasi in ordine di lettura (visita in profondità), per Prev / Next */
export async function sequenzaProgetto(progetto: string) {
  const { perId } = await albero();
  const root = perId.get(`progetto:${progetto}`);
  const seq: Nodo[] = [];
  const visita = (n: Nodo) => { seq.push(n); n.figli.forEach(visita); };
  if (root) visita(root);
  return seq;
}
