import dati from './identita-dati.json';

// Font disponibili senza caricare file: ospitati dal sito stesso (pacchetti @fontsource),
// quindi nessuna dipendenza da servizi esterni nel tempo.
// I valori stanno in identita-dati.json, letto anche dall'editor (Stile del progetto).
export const FONT: Record<string, string> = dati.font;

export type Identita = {
  font_titoli: string; font_testo: string;
  sfondo: string; testo: string; accento: string; tenue: string; testo_su_accento: string;
  maiuscolo_titoli?: boolean; raggio?: string;
};

// Punti di partenza: lo studente sceglie un preset e poi cambia quello che vuole.
export const PRESET = dati.preset as Record<string, Identita & { nome: string }>;

type Dati = {
  preset?: string;
  font_titoli?: string; font_titoli_file?: string;
  font_testo?: string; font_testo_file?: string;
  sfondo?: string; testo?: string; accento?: string; tenue?: string; testo_su_accento?: string;
  sfondo_media?: string; css?: string;
};

const pulisci = (s?: string) => (s ?? '').replace(/[<>{};]/g, '').trim();
const formato = (f: string) => ({ woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' } as Record<string, string>)[f.split('.').pop()?.toLowerCase() ?? ''] ?? 'woff2';

/** Calcola le regole CSS dell'identità, valide solo dentro .progetto */
export function cssIdentita(d: Dati | undefined, href: (p: string) => string) {
  const p = PRESET[d?.preset ?? 'catalogo'] ?? PRESET.catalogo;
  const v = { ...p, ...Object.fromEntries(Object.entries(d ?? {}).filter(([, x]) => x)) } as Identita & Dati;

  const regole: string[] = [];
  let ft = FONT[v.font_titoli] ?? FONT[p.font_titoli];
  let fb = FONT[v.font_testo] ?? FONT[p.font_testo];
  if (d?.font_titoli_file) {
    regole.push(`@font-face{font-family:"Titoli progetto";src:url("${href(pulisci(d.font_titoli_file))}") format("${formato(d.font_titoli_file)}");font-display:swap}`);
    ft = `"Titoli progetto", ${ft}`;
  }
  if (d?.font_testo_file) {
    regole.push(`@font-face{font-family:"Testo progetto";src:url("${href(pulisci(d.font_testo_file))}") format("${formato(d.font_testo_file)}");font-display:swap}`);
    fb = `"Testo progetto", ${fb}`;
  }
  const vars = [
    `--id-sfondo:${pulisci(v.sfondo)}`, `--id-testo:${pulisci(v.testo)}`,
    `--id-accento:${pulisci(v.accento)}`, `--id-tenue:${pulisci(v.tenue)}`,
    `--id-su-accento:${pulisci(v.testo_su_accento)}`,
    `--id-font-titoli:${ft}`, `--id-font-testo:${fb}`,
    `--id-maiuscolo:${v.maiuscolo_titoli ? 'uppercase' : 'none'}`,
    `--id-raggio:${v.raggio ?? '0px'}`,
  ];
  regole.push(`.progetto{${vars.join(';')}}`);
  if (d?.sfondo_media) regole.push(`.progetto{background-image:url("${href(pulisci(d.sfondo_media))}");background-size:cover;background-attachment:fixed}`);
  // CSS avanzato dello studente: confinato al contenuto del progetto con @scope
  if (d?.css?.trim()) regole.push(`@scope (.progetto) {\n${d.css.replace(/<\/?style/gi, '')}\n}`);
  return regole.join('\n');
}

/** Contrasto WCAG tra due colori esadecimali (per l'avviso nel CMS e nel build) */
export function contrasto(a: string, b: string) {
  const lum = (h: string) => {
    const m = h.replace('#', '').match(/.{2}/g);
    if (!m) return 0;
    const [r, g, bb] = m.map(x => { const c = parseInt(x, 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bb;
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
