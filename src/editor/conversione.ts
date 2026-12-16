import { formatoDa } from './campi';
// Traduce i blocchi salvati nei file (.md) nel formato dell'editor visivo e viceversa.
// I testi nei file restano in Markdown; nell'editor diventano HTML modificabile sulla pagina.
import { marked } from 'marked';
import TurndownService from 'turndown';

let n = 0;
const nuovoId = (tipo: string) => `${tipo}-${Date.now().toString(36)}-${(n++).toString(36)}`;

const td = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', emDelimiter: '*', strongDelimiter: '**' });
td.keep(['u']);
// le parole colorate restano <span style="color:…">, con il Markdown dentro (come nei file migrati)
td.addRule('colore', {
  filter: (n: any) => n.nodeName === 'SPAN' && /color/i.test(n.getAttribute('style') ?? ''),
  replacement: (c: string, n: any) => {
    let col = (n.getAttribute('style') ?? '').match(/color\s*:\s*([^;]+)/i)?.[1]?.trim().replace(/["<>]/g, '');
    const rgb = col?.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (rgb) col = '#' + rgb.slice(1, 4).map((x) => Number(x).toString(16).padStart(2, '0')).join('');
    return col && c ? `<span style="color:${col}">${c}</span>` : c;
  },
});
td.addRule('barrato', { filter: ['s', 'del'] as any, replacement: (c) => `~~${c}~~` });

export const mdInHtml = (md?: string) => (md ? (marked.parse(md, { async: false }) as string) : '');
export const htmlInMd = (html?: string) => {
  if (!html) return '';
  const md = td.turndown(html).replace(/\n{3,}/g, '\n\n').trim();
  return md;
};

// ---- campi comuni dello sfondo della sezione
const CAMPI_FASCIA = ['sfondo', 'colore_sfondo', 'immagine_sfondo', 'velo', 'colore_velo', 'colore_testo', 'allineamento'] as const;
const fasciaIn = (b: any) => Object.fromEntries(CAMPI_FASCIA.map((k) => [k, b[k] ?? (k === 'velo' ? 0 : '')]));
const fasciaOut = (f: any = {}) => Object.fromEntries(CAMPI_FASCIA.map((k) => [k, k === 'velo' ? (f.velo || undefined) : f[k]]));

function elementoIn(e: any) {
  switch (e.tipo) {
    case 'testo': return { type: 'Testo', props: { id: nuovoId('testo'), corpo: mdInHtml(e.corpo), stile: e.stile ?? 'normale', font: e.font ?? '', colore: e.colore ?? '', allineamento: e.allineamento ?? '' } };
    case 'immagine': return { type: 'Immagine', props: { id: nuovoId('immagine'), immagine: e.immagine ?? '', alt: e.alt ?? '', ingrandibile: e.ingrandibile === true ? 'si' : 'no', didascalia: e.didascalia ?? '', dimensione: e.dimensione ?? '100', proporzione: e.proporzione ?? '', formato: formatoDa(e.dimensione, e.proporzione), posizione: e.posizione ?? '', zoom: e.zoom ?? 100, link: e.link ?? '' } };
    case 'embed': return { type: 'Video', props: { id: nuovoId('video'), url: e.url ?? '', altezza: e.altezza ?? 0 } };
    case 'pulsante': return { type: 'Pulsante', props: { id: nuovoId('pulsante'), testo: e.testo ?? '', link: e.link ?? '' } };
    case 'spazio': return { type: 'Spazio', props: { id: nuovoId('spazio'), altezza: e.altezza ?? 24 } };
    case 'evidenza': return { type: 'Evidenza', props: { id: nuovoId('evidenza'), titolo: e.titolo ?? '', corpo: mdInHtml(e.corpo), variante: e.variante ?? 'tenue', sfondo: e.sfondo ?? '', testo: e.testo ?? '' } };
    case 'file': return { type: 'File', props: { id: nuovoId('file'), allegato: { file: e.file ?? '', peso: e.peso ?? 0 }, titolo: e.titolo ?? '', descrizione: e.descrizione ?? '' } };
  }
  return null;
}

function elementoOut(c: any) {
  const p = c.props;
  switch (c.type) {
    case 'Testo': return { tipo: 'testo', corpo: htmlInMd(p.corpo), stile: p.stile === 'normale' ? undefined : p.stile, font: p.font, colore: p.colore, allineamento: p.allineamento };
    case 'Immagine': return { tipo: 'immagine', immagine: p.immagine, alt: p.alt, ingrandibile: p.ingrandibile === 'si' ? true : undefined, didascalia: p.didascalia, dimensione: p.dimensione && p.dimensione !== '100' ? p.dimensione : undefined, proporzione: p.proporzione, posizione: p.posizione && p.posizione !== '50% 50%' ? p.posizione : undefined, zoom: p.zoom && p.zoom > 100 ? p.zoom : undefined, link: p.link };
    case 'Video': return { tipo: 'embed', url: p.url, altezza: p.altezza || undefined };
    case 'Pulsante': return { tipo: 'pulsante', testo: p.testo, link: p.link };
    case 'Spazio': return { tipo: 'spazio', altezza: p.altezza ?? 24 };
    case 'Evidenza': return { tipo: 'evidenza', titolo: p.titolo || undefined, corpo: htmlInMd(p.corpo), variante: p.variante === 'pieno' ? 'pieno' : undefined, sfondo: p.sfondo || undefined, testo: p.testo || undefined };
    case 'File': return { tipo: 'file', file: p.allegato?.file, peso: p.allegato?.peso || undefined, titolo: p.titolo, descrizione: p.descrizione };
  }
  return null;
}

export function blocchiInPuck(blocchi: any[] = []) {
  return blocchi.map((b) => {
    const fascia = fasciaIn(b);
    switch (b.tipo) {
      case 'riga': return {
        type: 'Sezione', props: {
          id: nuovoId('sezione'), fascia, altezza: b.altezza ?? 'auto', allineamento_verticale: b.allineamento_verticale ?? 'alto',
          colonne: (b.colonne ?? []).map((c: any) => ({
            type: 'Colonna', props: { id: nuovoId('colonna'), larghezza: c.larghezza ?? 6, spazio_prima: c.spazio_prima ?? 0, elementi: (c.elementi ?? []).map(elementoIn).filter(Boolean) },
          })),
        },
      };
      case 'testo': return { type: 'TestoSemplice', props: { id: nuovoId('testo'), fascia, corpo: mdInHtml(b.corpo) } };
      case 'immagine': return { type: 'ImmagineGrande', props: { id: nuovoId('immagine'), fascia, immagine: b.immagine ?? '', alt: b.alt ?? '', ingrandibile: b.ingrandibile === true ? 'si' : 'no', didascalia: b.didascalia ?? '', larghezza: b.larghezza ?? 'piena', dimensione: b.dimensione ?? '100', proporzione: b.proporzione ?? '', formato: formatoDa(b.dimensione, b.proporzione) } };
      case 'media_testo': return { type: 'MediaTesto', props: { id: nuovoId('media'), fascia, immagine: b.immagine ?? '', alt: b.alt ?? '', ingrandibile: b.ingrandibile === true ? 'si' : 'no', corpo: mdInHtml(b.corpo), lato_immagine: b.lato_immagine ?? 'sinistra' } };
      case 'griglia': return { type: 'Galleria', props: { id: nuovoId('galleria'), fascia, colonne: b.colonne ?? 3, ingrandibile: b.ingrandibile === true ? 'si' : 'no', elementi: (b.elementi ?? []).map((e: any) => ({ immagine: e.immagine ?? '', alt: e.alt ?? '', didascalia: e.didascalia ?? '' })) } };
      case 'embed': return { type: 'VideoGrande', props: { id: nuovoId('video'), fascia, url: b.url ?? '', proporzione: b.proporzione ?? '16:9' } };
    }
    return null;
  }).filter(Boolean);
}

const ELEMENTI = ['Testo', 'Immagine', 'Video', 'Pulsante', 'Spazio', 'Evidenza', 'File'];

export function puckInBlocchi(contenuto: any[] = []) {
  const out: any[] = [];
  for (const c of contenuto) {
    const p = c.props ?? {};
    // un elemento o una colonna lasciati fuori da una sezione diventano una sezione a tutta larghezza
    if (ELEMENTI.includes(c.type)) { out.push({ tipo: 'riga', colonne: [{ larghezza: 12, elementi: [elementoOut(c)] }] }); continue; }
    if (c.type === 'Colonna') { out.push({ tipo: 'riga', colonne: [colonnaOut(c)] }); continue; }
    const fascia = fasciaOut(p.fascia);
    switch (c.type) {
      case 'Sezione': out.push({ tipo: 'riga', ...fascia, altezza: p.altezza === 'auto' ? undefined : p.altezza, allineamento_verticale: p.allineamento_verticale === 'alto' ? undefined : p.allineamento_verticale, colonne: (p.colonne ?? []).map(colonnaOut) }); break;
      case 'TestoSemplice': out.push({ tipo: 'testo', ...fascia, corpo: htmlInMd(p.corpo) }); break;
      case 'ImmagineGrande': out.push({ tipo: 'immagine', ...fascia, immagine: p.immagine, alt: p.alt, ingrandibile: p.ingrandibile === 'si' ? true : undefined, didascalia: p.didascalia, larghezza: p.larghezza, dimensione: p.dimensione === '100' ? undefined : p.dimensione, proporzione: p.proporzione }); break;
      case 'MediaTesto': out.push({ tipo: 'media_testo', ...fascia, immagine: p.immagine, alt: p.alt, ingrandibile: p.ingrandibile === 'si' ? true : undefined, corpo: htmlInMd(p.corpo), lato_immagine: p.lato_immagine }); break;
      case 'Galleria': out.push({ tipo: 'griglia', ...fascia, colonne: p.colonne, ingrandibile: p.ingrandibile === 'si' ? true : undefined, elementi: (p.elementi ?? []).filter((e: any) => e.immagine) }); break;
      case 'VideoGrande': out.push({ tipo: 'embed', ...fascia, url: p.url, proporzione: p.proporzione }); break;
    }
  }
  return out;
}

function colonnaOut(c: any) {
  const p = c.props ?? {};
  const elementi = (p.elementi ?? []).map((e: any) => (ELEMENTI.includes(e.type) ? elementoOut(e) : null)).filter(Boolean);
  return { larghezza: p.larghezza ?? 6, spazio_prima: p.spazio_prima || undefined, elementi };
}

// ---- pagina intera
export function paginaInPuck(r: { dati: any; identita: any }) {
  const d = r.dati;
  return {
    content: [],
    root: {
      props: {
        titolo: d.titolo ?? '', sottotitolo: d.sottotitolo ?? '', intestazione: d.intestazione ?? 'automatica', copertina: d.copertina ?? '',
        identita: { preset: 'catalogo', ...(r.identita ?? {}) },
        nascosta_menu: !!d.nascosta_menu,
        testata_sfondo: d.testata_sfondo ?? '', testata_testo: d.testata_testo ?? '',
        blocchi: blocchiInPuck(d.blocchi),
      },
    },
  };
}

export function puckInPagina(data: any) {
  const p = data.root?.props ?? {};
  // eventuali blocchi finiti nella zona principale di Puck vanno in coda
  const contenuto = [...(p.blocchi ?? []), ...(data.content ?? [])];
  return {
    campi: {
      titolo: p.titolo, sottotitolo: p.sottotitolo, copertina: p.copertina,
      intestazione: p.intestazione === 'automatica' ? undefined : p.intestazione,
      nascosta_menu: !!p.nascosta_menu,
      testata_sfondo: p.testata_sfondo || undefined, testata_testo: p.testata_testo || undefined,
      blocchi: puckInBlocchi(contenuto),
    },
    identita: p.identita,
  };
}
