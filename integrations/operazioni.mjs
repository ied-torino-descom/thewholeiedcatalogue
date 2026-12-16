// Tutte le operazioni del CMS sui contenuti (pagine, struttura, corsi, anni).
// Lavorano su un "archivio" astratto: in locale sono i file del computer,
// online saranno i file su GitHub (stesse funzioni, cambia solo l'archivio).
import { parseDocument } from 'yaml';

export const ID_OK = /^[a-z0-9][a-z0-9_-]*$/i;
const COLLEZIONI = ['progetti', 'fasi', 'catalogo'];

export const slug = (t) => (String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pagina').slice(0, 60);

// toglie i valori vuoti, così i file restano puliti
function pulisci(v) {
  if (Array.isArray(v)) return v.map(pulisci);
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) if (x !== '' && x !== null && x !== undefined) o[k] = pulisci(x);
    return o;
  }
  return v;
}

const yamlTesto = (o) => { const d = parseDocument(''); d.contents = d.createNode(pulisci(o)); return d.toString({ lineWidth: 0, indentSeq: false }); };

// una pagina nuova parte con un titolo, un testo e un posto per l'immagine
const PARTENZA = [
  { tipo: 'riga', colonne: [{ larghezza: 12, elementi: [{ tipo: 'testo', stile: 'titolo', corpo: 'Titolo della sezione' }] }] },
  { tipo: 'riga', colonne: [
    { larghezza: 6, elementi: [{ tipo: 'testo', corpo: 'Scrivi qui il testo. Trascina dalla colonna di sinistra altre sezioni, colonne, immagini e video.' }] },
    { larghezza: 6, elementi: [{ tipo: 'immagine', immagine: '' }] },
  ] },
];

export function creaOperazioni(archivio) {
  const percorso = (col, id) => {
    if (!COLLEZIONI.includes(col) || !ID_OK.test(id ?? '')) throw new Error('Pagina non valida');
    return `src/content/${col}/${id}.md`;
  };

  async function leggi(col, id) {
    const testo = await archivio.leggi(percorso(col, id));
    if (testo == null) throw new Error('Pagina non trovata');
    const m = testo.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!m) throw new Error('Intestazione YAML mancante');
    return { col, id, doc: parseDocument(m[1]), corpo: m[2] };
  }
  async function scrivi({ col, id, doc, corpo }) {
    await archivio.scrivi(percorso(col, id), `---\n${doc.toString({ lineWidth: 0, indentSeq: false }).trimEnd()}\n---\n${corpo ?? ''}`);
  }
  async function crea(col, id, dati) {
    await archivio.scrivi(percorso(col, id), `---\n${yamlTesto(dati)}---\n`);
  }
  function imposta(doc, chiave, valore) {
    const v = pulisci(valore);
    if (v === '' || v === null || v === undefined || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)) doc.delete(chiave);
    else doc.set(chiave, doc.createNode(v));
  }
  async function tutte(col) {
    const nomi = await archivio.elenca(`src/content/${col}`);
    const out = [];
    for (const n of nomi.filter((n) => n.endsWith('.md'))) {
      const id = n.slice(0, -3);
      try { out.push({ id, ...(await leggi(col, id)).doc.toJS() }); } catch { /* file rovinato: lo saltiamo */ }
    }
    return out;
  }
  async function idLibero(col, base) {
    const nomi = new Set(await archivio.elenca(`src/content/${col}`));
    let id = base, i = 2;
    while (nomi.has(`${id}.md`)) id = `${base}-${i++}`;
    return id;
  }
  const perOrdine = (a, b) => (a.ordine ?? 99) - (b.ordine ?? 99) || String(a.titolo).localeCompare(String(b.titolo));

  // ---------------- lettura
  async function catalogo() {
    const [cat, prog, fasi] = await Promise.all([tutte('catalogo'), tutte('progetti'), tutte('fasi')]);
    const nFasi = {};
    for (const f of fasi) nFasi[f.progetto] = (nFasi[f.progetto] ?? 0) + 1;
    const corsi = cat.filter((c) => c.tipo_pagina === 'corso').sort(perOrdine).map((c) => ({
      id: c.id, titolo: c.titolo, ordine: c.ordine, copertina: c.copertina,
      anni: cat.filter((a) => a.tipo_pagina === 'anno' && a.genitore === c.id).sort(perOrdine).map((a) => ({
        id: a.id, titolo: a.titolo, ordine: a.ordine, abstract: a.abstract ?? '', docenti: a.docenti ?? [],
        progetti: prog.filter((p) => p.anno === a.id).sort(perOrdine)
          .map((p) => ({ id: p.id, titolo: p.titolo, copertina: p.anteprima ?? p.copertina, autori: p.autori ?? [], pagine: nFasi[p.id] ?? 0, nascosta: !!p.nascosta_menu })),
      })),
    }));
    const pagine = cat.filter((c) => c.tipo_pagina === 'pagina' && c.id !== 'home-page').sort(perOrdine)
      .map((c) => ({ id: c.id, titolo: c.titolo, nascosta: !!c.nascosta_menu }));
    return { corsi, pagine };
  }

  async function progetto(id) {
    const p = (await leggi('progetti', id)).doc.toJS();
    const fasi = (await tutte('fasi')).filter((f) => f.progetto === id)
      .map((f) => ({ id: f.id, titolo: f.titolo, sotto: f.sotto || '', ordine: f.ordine ?? 99, nascosta: !!f.nascosta_menu }));
    const { corsi } = await catalogo();
    const anni = corsi.flatMap((c) => c.anni.map((a) => ({ id: a.id, titolo: `${c.titolo} · ${a.titolo}` })));
    return { progetto: { id, titolo: p.titolo, autori: p.autori ?? [], anno: p.anno, copertina: p.copertina, anteprima: p.anteprima ?? '', nascosta: !!p.nascosta_menu }, identita: p.identita ?? { preset: 'catalogo' }, fasi, anni };
  }

  // pagine a cui si può collegare un pulsante: quelle del progetto, oppure quelle del sito (fuori dai progetti)
  async function pagineCollegabili(pid) {
    if (pid) {
      const prog = (await leggi('progetti', pid)).doc.toJS();
      const fasi = (await tutte('fasi')).filter((f) => f.progetto === pid).sort((a, b) => (a.ordine ?? 99) - (b.ordine ?? 99));
      return [{ titolo: prog.titolo, url: `/progetti/${pid}/` }, ...fasi.map((f) => ({ titolo: f.titolo, url: `/progetti/${pid}/${f.id}/` }))];
    }
    const cat = (await tutte('catalogo')).filter((c) => c.id !== 'home-page-en').sort((a, b) => (a.ordine ?? 99) - (b.ordine ?? 99));
    const corsi = cat.filter((c) => c.tipo_pagina === 'corso');
    return [
      ...cat.filter((c) => c.id === 'home-page').map((c) => ({ titolo: c.titolo, url: '/' })),
      ...corsi.flatMap((c) => [{ titolo: c.titolo, url: `/${c.id}/` }, ...cat.filter((a) => a.tipo_pagina === 'anno' && a.genitore === c.id).map((a) => ({ titolo: `${c.titolo} · ${a.titolo}`, url: `/${c.id}/#${a.id}` }))]),
      ...cat.filter((c) => c.id !== 'home-page' && !['corso', 'anno'].includes(c.tipo_pagina)).map((c) => ({ titolo: c.titolo, url: `/${c.id}/` })),
    ];
  }

  async function pagina(col, id) {
    const dati = (await leggi(col, id)).doc.toJS();
    if (col === 'catalogo') return { dati, progetto: id, titoloProgetto: '', autori: [], identita: { preset: 'catalogo' }, pagine: await pagineCollegabili('') };
    const pid = col === 'progetti' ? id : dati.progetto;
    const prog = (await leggi('progetti', pid)).doc.toJS();
    return { dati, progetto: pid, titoloProgetto: prog.titolo, autori: prog.autori ?? [], identita: prog.identita ?? { preset: 'catalogo' }, pagine: await pagineCollegabili(pid) };
  }

  // ---------------- scrittura
  async function salvaPagina(col, id, { campi, identita }) {
    const p = await leggi(col, id);
    if ('titolo' in campi && !String(campi.titolo ?? '').trim()) throw new Error('La pagina ha bisogno di un titolo');
    for (const k of ['titolo', 'titolo_esteso', 'sottotitolo', 'intestazione', 'copertina', 'testata_sfondo', 'testata_testo', 'blocchi']) if (k in campi) imposta(p.doc, k, campi[k]);
    if ('nascosta_menu' in campi) { if (campi.nascosta_menu) p.doc.set('nascosta_menu', true); else p.doc.delete('nascosta_menu'); }
    if (col === 'progetti' && identita) imposta(p.doc, 'identita', identita);
    await scrivi(p);
  }

  async function nuovaPagina({ tipo, titolo, progetto: pid, anno, autori, sotto }) {
    titolo = String(titolo ?? '').trim();
    if (!titolo) throw new Error('Serve un titolo');
    if (tipo === 'fase') {
      await leggi('progetti', pid);
      const fasi = (await tutte('fasi')).filter((d) => d.progetto === pid);
      if (sotto && !fasi.some((f) => f.id === sotto)) throw new Error('Pagina madre non trovata');
      const fratelli = fasi.filter((f) => (f.sotto || '') === (sotto || ''));
      const id = await idLibero('fasi', slug(titolo));
      await crea('fasi', id, { titolo, progetto: pid, sotto: sotto || undefined, ordine: Math.max(0, ...fratelli.map((f) => f.ordine ?? 0)) + 1, blocchi: PARTENZA });
      return { col: 'fasi', id };
    }
    if (tipo === 'progetto') {
      const a = (await tutte('catalogo')).find((x) => x.id === anno && x.tipo_pagina === 'anno');
      if (!a) throw new Error('Anno non trovato');
      const ordini = (await tutte('progetti')).filter((d) => d.anno === anno).map((d) => d.ordine ?? 0);
      const id = await idLibero('progetti', slug(titolo));
      const nomi = String(autori ?? '').split(/[,;\n]/).map((x) => x.trim()).filter(Boolean);
      await crea('progetti', id, { titolo, corso: a.genitore, anno, ordine: Math.max(0, ...ordini) + 1, autori: nomi.length ? nomi : undefined, identita: { preset: 'catalogo' }, blocchi: PARTENZA });
      return { col: 'progetti', id };
    }
    throw new Error('Tipo non valido');
  }

  // struttura delle pagine di un progetto: [{id, sotto, ordine}]
  async function salvaStruttura(pid, voci) {
    const fasi = (await tutte('fasi')).filter((f) => f.progetto === pid);
    const ids = new Set(fasi.map((f) => f.id));
    const madre = new Map(voci.map((v) => [v.id, v.sotto || '']));
    for (const v of voci) {
      if (!ids.has(v.id)) throw new Error('Pagina estranea al progetto');
      if (v.sotto && !ids.has(v.sotto)) throw new Error('Pagina madre non valida');
      // niente cerchi: una pagina non può finire dentro una sua sottopagina
      let x = v.sotto, passi = 0;
      while (x) { if (x === v.id || passi++ > 100) throw new Error('Struttura non valida'); x = madre.get(x) ?? ''; }
    }
    for (const v of voci) {
      const f = fasi.find((x) => x.id === v.id);
      if ((f.sotto || '') === (v.sotto || '') && f.ordine === v.ordine) continue;
      const p = await leggi('fasi', v.id);
      imposta(p.doc, 'sotto', v.sotto || '');
      p.doc.set('ordine', v.ordine);
      await scrivi(p);
    }
  }

  async function salvaProgetto(pid, { titolo, autori, anno, anteprima }) {
    const p = await leggi('progetti', pid);
    if (anteprima !== undefined) imposta(p.doc, 'anteprima', anteprima);
    if (titolo !== undefined) { if (!String(titolo).trim()) throw new Error('Serve un titolo'); p.doc.set('titolo', String(titolo).trim()); }
    if (autori !== undefined) imposta(p.doc, 'autori', (Array.isArray(autori) ? autori : String(autori).split(/[,;\n]/)).map((x) => String(x).trim()).filter(Boolean));
    if (anno !== undefined && anno !== p.doc.get('anno')) {
      const a = (await tutte('catalogo')).find((x) => x.id === anno && x.tipo_pagina === 'anno');
      if (!a) throw new Error('Anno non trovato');
      p.doc.set('anno', anno); p.doc.set('corso', a.genitore);
    }
    await scrivi(p);
  }

  // elimina una pagina e tutte le sue sottopagine; un progetto con tutte le sue pagine
  async function elimina(col, id) {
    if (col === 'fasi') {
      const f = (await leggi('fasi', id)).doc.toJS();
      const fasi = (await tutte('fasi')).filter((x) => x.progetto === f.progetto);
      const via = [id];
      for (let i = 0; i < via.length; i++) fasi.filter((x) => x.sotto === via[i]).forEach((x) => via.push(x.id));
      for (const x of via) await archivio.elimina(percorso('fasi', x));
      return { eliminate: via.length };
    }
    if (col === 'progetti') {
      await leggi('progetti', id);
      const fasi = (await tutte('fasi')).filter((x) => x.progetto === id);
      for (const x of fasi) await archivio.elimina(percorso('fasi', x.id));
      await archivio.elimina(percorso('progetti', id));
      return { eliminate: fasi.length + 1 };
    }
    if (col === 'catalogo') {
      const cat = await tutte('catalogo');
      const c = cat.find((x) => x.id === id);
      if (!c || c.id === 'home-page' || !['corso', 'anno', 'pagina'].includes(c.tipo_pagina)) throw new Error('Questa pagina non si può eliminare');
      if (c.tipo_pagina === 'corso' && cat.some((x) => x.genitore === id)) throw new Error('Prima elimina gli anni di questo corso');
      if (c.tipo_pagina === 'anno' && (await tutte('progetti')).some((x) => x.anno === id)) throw new Error('Prima sposta o elimina i progetti di questo anno');
      await archivio.elimina(percorso('catalogo', id));
      return { eliminate: 1 };
    }
    throw new Error('Non si può eliminare');
  }

  // ---------------- corsi e anni (area docenti)
  async function nuovoCorso({ titolo, anno }) {
    titolo = String(titolo ?? '').trim();
    if (!titolo) throw new Error('Serve il nome del corso');
    const cat = await tutte('catalogo');
    const id = await idLibero('catalogo', slug(titolo));
    await crea('catalogo', id, { titolo, tipo_pagina: 'corso', ordine: Math.max(0, ...cat.map((c) => c.ordine ?? 0)) + 1, blocchi: [] });
    if (String(anno ?? '').trim()) await nuovoAnno({ corso: id, titolo: anno });
    return { id };
  }

  async function nuovoAnno({ corso, titolo }) {
    titolo = String(titolo ?? '').trim();
    if (!titolo) throw new Error('Serve il nome dell\'anno, per esempio 2026/27');
    const cat = await tutte('catalogo');
    if (!cat.some((c) => c.id === corso && c.tipo_pagina === 'corso')) throw new Error('Corso non trovato');
    const fratelli = cat.filter((a) => a.genitore === corso);
    const id = await idLibero('catalogo', `${corso}-${slug(titolo)}`);
    // l'anno nuovo va in cima, prima dei precedenti
    await crea('catalogo', id, { titolo, tipo_pagina: 'anno', solo_menu: true, genitore: corso, ordine: Math.min(1, ...fratelli.map((a) => a.ordine ?? 1)) - 1 });
    return { id };
  }

  // pagine libere del sito (es. "Chi siamo"): vanno nel menu dopo i corsi
  async function nuovaPaginaLibera({ titolo }) {
    titolo = String(titolo ?? '').trim();
    if (!titolo) throw new Error('Serve un titolo');
    const cat = await tutte('catalogo');
    const id = await idLibero('catalogo', slug(titolo));
    const ordini = cat.filter((c) => c.tipo_pagina === 'pagina' && c.id !== 'home-page').map((c) => c.ordine ?? 100);
    await crea('catalogo', id, { titolo, tipo_pagina: 'pagina', ordine: Math.max(100, ...ordini) + 1, blocchi: PARTENZA });
    return { col: 'catalogo', id };
  }

  // stile (identità) del progetto; il CSS avanzato lo cambiano solo i docenti
  async function salvaIdentita(pid, identita, { docente = true } = {}) {
    const p = await leggi('progetti', pid);
    const prima = p.doc.toJS().identita ?? {};
    const nuova = { ...identita };
    if (!docente) nuova.css = prima.css;
    imposta(p.doc, 'identita', nuova);
    await scrivi(p);
  }

  // mostra o nasconde una pagina nel menu laterale (la pagina resta raggiungibile)
  async function visibilita(col, id, nascosta) {
    const p = await leggi(col, id);
    if (nascosta) p.doc.set('nascosta_menu', true); else p.doc.delete('nascosta_menu');
    await scrivi(p);
  }

  async function rinomina(col, id, titolo) {
    titolo = String(titolo ?? '').trim();
    if (!titolo) throw new Error('Serve un nome');
    const p = await leggi(col, id);
    p.doc.set('titolo', titolo);
    await scrivi(p);
  }

  // abstract di un anno accademico (sintesi del brief) e docenti, sotto l'anno nella pagina del corso
  async function abstract(id, testo, docenti) {
    testo = String(testo ?? '').replace(/\r\n/g, '\n').trim();
    if (testo.length > 1500) throw new Error('L\'abstract è troppo lungo: al massimo 1500 caratteri');
    const p = await leggi('catalogo', id);
    if (p.doc.get('tipo_pagina') !== 'anno') throw new Error('L\'abstract si mette solo negli anni');
    if (testo) p.doc.set('abstract', testo); else p.doc.delete('abstract');
    if (docenti !== undefined) {
      const nomi = (Array.isArray(docenti) ? docenti : String(docenti).split('\n')).map((x) => String(x).trim()).filter(Boolean).slice(0, 20);
      if (nomi.length) p.doc.set('docenti', nomi); else p.doc.delete('docenti');
    }
    await scrivi(p);
  }

  // ordine di corsi, anni o progetti: elenco di id nell'ordine voluto
  async function riordina(col, ids, da = 1) {
    let n = da;
    for (const id of ids) {
      const p = await leggi(col, id);
      if (p.doc.get('ordine') !== n) { p.doc.set('ordine', n); await scrivi(p); }
      n++;
    }
  }

  return { catalogo, progetto, pagina, salvaPagina, nuovaPagina, nuovaPaginaLibera, salvaStruttura, salvaProgetto, salvaIdentita, visibilita, elimina, nuovoCorso, nuovoAnno, rinomina, abstract, riordina };
}
