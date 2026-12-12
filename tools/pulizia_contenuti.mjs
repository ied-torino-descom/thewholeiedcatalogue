// Pulizia dei contenuti migrati:
//  1. toglie le pagine "playground" dei singoli studenti (sottopagine dei Teamwork) e i link che ci portano;
//  2. toglie le vecchie righe di navigazione "Prev / Next / < … / … >" rimaste dal Google Site;
//  3. trasforma i vecchi link "Pagina.html" in indirizzi del sito (o li toglie, se la pagina non c'è).
// Le pagine e le immagini tolte vengono SPOSTATE in una cartella di riserva, non cancellate.
//
// Uso: node tools/pulizia_contenuti.mjs <cartella-progetto> <cartella-riserva> [--applica]
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { parseDocument } from 'yaml';

const [radice, riserva] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const applica = process.argv.includes('--applica');
const C = join(radice, 'src/content');
const leggi = (col, id) => {
  const t = readFileSync(join(C, col, `${id}.md`), 'utf8');
  const m = t.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  return { col, id, doc: parseDocument(m[1]), corpo: m[2] };
};
const pagine = [];
for (const col of ['catalogo', 'progetti', 'fasi'])
  for (const f of readdirSync(join(C, col)).filter((f) => f.endsWith('.md'))) pagine.push(leggi(col, f.slice(0, -3)));
const dati = (p) => p.doc.toJS();

// ---------- 1. pagine playground
const via = pagine.filter((p) => p.col === 'fasi' && (dati(p).sotto || /playground/i.test(dati(p).titolo)));
const viaId = new Set(via.map((p) => p.id));

// ---------- indirizzi delle pagine e nomi dei vecchi file .html
const norm = (s) => decodeURIComponent(s).replace(/\.html$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const url = (p) => p.col === 'progetti' ? `/progetti/${p.id}/` : p.col === 'fasi' ? `/progetti/${dati(p).progetto}/${p.id}/` : p.id === 'home-page' ? '/' : `/${p.id}/`;
const perNome = new Map();
for (const p of pagine) {
  const d = dati(p);
  for (const k of [d.migrato_da, d.titolo, p.id].filter(Boolean)) {
    const n = norm(String(k));
    if (!perNome.has(n)) perNome.set(n, []);
    perNome.get(n).push(p);
  }
}
const progettoDi = (p) => (p.col === 'progetti' ? p.id : dati(p).progetto);
// prima nello stesso progetto (anche ignorando numeri e sigle iniziali, es. "3 Ricerca" = "3NA - Ricerca"), poi ovunque
const senzaSigla = (n) => n.replace(/^\d*(na|dt|jy|ob|g5)?/, '');
function trova(link, da) {
  const n = norm(link), mio = progettoDi(da);
  const l = perNome.get(n) ?? [];
  const stesso = l.find((p) => progettoDi(p) === mio);
  if (stesso) return stesso;
  const simile = pagine.find((p) => progettoDi(p) === mio && [dati(p).migrato_da, dati(p).titolo].filter(Boolean).some((k) => senzaSigla(norm(String(k))) === senzaSigla(n)));
  return simile ?? l[0];
}

// ---------- pulizia dei testi
const pulito = (t) => String(t ?? '')
  .replace(/<[^>]+>/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`\\]/g, '')
  .replace(/[\p{Extended_Pictographic}️]/gu, '').replace(/\s+/g, ' ').trim();
const ÈNAV = (t) => {
  const c = pulito(t);
  return c.length > 0 && c.length < 60 && (/^(<-?|‹|←)\s*/.test(c) || /^(prev|next)\b/i.test(c) || /^(precedente|successivo|successiva)$/i.test(c) || /(-?>|›|→)$/.test(c));
};
const report = { pagineTolte: via.map((p) => `${dati(p).progetto}/${p.id}`), righeNav: [], elementiTolti: [], linkSistemati: [], linkTolti: [], immaginiSpostate: [] };

function sistemaLink(testo, da, dove) {
  const removed = { tutto: false };
  const nuovo = String(testo ?? '').replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (m, etichetta, href) => {
    let bersaglio = null;
    const interno = href.match(/^\/progetti\/[^/]+\/([^/]+)\/?$/);
    if (interno && viaId.has(interno[1])) bersaglio = 'via';
    else if (/\.html(#.*)?$/i.test(href)) {
      const p = trova(href.replace(/#.*$/, ''), da);
      bersaglio = !p ? null : viaId.has(p.id) ? 'via' : url(p);
    } else return m;
    if (bersaglio && bersaglio !== 'via') { report.linkSistemati.push(`${dove}: ${href} → ${bersaglio}`); return `[${etichetta}](${bersaglio})`; }
    report.linkTolti.push(`${dove}: ${href}${bersaglio === 'via' ? ' (playground, tolto anche il testo)' : ' (pagina non presente)'}`);
    return bersaglio === 'via' ? '' : etichetta;
  });
  return nuovo;
}

const tocca = new Set();
for (const p of pagine) {
  if (viaId.has(p.id)) continue;
  const d = dati(p);
  const dove = `${p.col}/${p.id}`;
  let blocchi = d.blocchi ?? [];
  const prima = JSON.stringify(blocchi);
  const testoTolto = (t) => (/play\s*g/i.test(pulito(t)) && pulito(t).length < 60);
  blocchi = blocchi.map((b, i) => {
    if (b.tipo === 'riga') {
      const elementi = (b.colonne ?? []).flatMap((c) => c.elementi ?? []);
      const testi = elementi.filter((e) => e.tipo !== 'spazio');
      if (testi.length && testi.every((e) => (e.tipo === 'testo' && ÈNAV(e.corpo)) || (e.tipo === 'pulsante' && ÈNAV(e.testo)))) {
        report.righeNav.push(`${dove} riga ${i + 1}: ${testi.map((e) => pulito(e.corpo ?? e.testo)).join(' | ')}`);
        return null;
      }
      const colonne = (b.colonne ?? []).map((c) => {
        const el = (c.elementi ?? []).map((e) => {
          if (e.tipo !== 'testo') return e;
          if (testoTolto(e.corpo)) { report.elementiTolti.push(`${dove}: ${pulito(e.corpo)}`); return null; }
          return { ...e, corpo: sistemaLink(e.corpo, p, dove) };
        }).filter(Boolean);
        return (c.elementi ?? []).length && !el.length ? null : { ...c, elementi: el };
      }).filter(Boolean);
      return colonne.length ? { ...b, colonne } : null;
    }
    if (b.tipo === 'testo' && ÈNAV(b.corpo)) { report.righeNav.push(`${dove} blocco ${i + 1}: ${pulito(b.corpo)}`); return null; }
    if (b.tipo === 'testo' && testoTolto(b.corpo)) { report.elementiTolti.push(`${dove}: ${pulito(b.corpo)}`); return null; }
    if ('corpo' in b) return { ...b, corpo: sistemaLink(b.corpo, p, dove) };
    if (b.tipo === 'griglia') return { ...b, elementi: (b.elementi ?? []).map((e) => ({ ...e, didascalia: e.didascalia && sistemaLink(e.didascalia, p, dove) })) };
    return b;
  }).filter(Boolean);
  if (JSON.stringify(blocchi) !== prima) { p.doc.set('blocchi', p.doc.createNode(blocchi)); tocca.add(p); }
}

// ---------- immagini usate solo dalle pagine tolte
const usate = new Set();
for (const p of pagine) if (!viaId.has(p.id)) for (const m of p.doc.toString().matchAll(/\/media\/[^\s"')]+/g)) usate.add(m[0]);
const daSpostare = new Set();
for (const p of via) for (const m of readFileSync(join(C, 'fasi', `${p.id}.md`), 'utf8').matchAll(/\/media\/[^\s"')]+/g)) if (!usate.has(m[0])) daSpostare.add(m[0]);
report.immaginiSpostate = [...daSpostare];

console.log(JSON.stringify({
  pagineTolte: report.pagineTolte, righeNav: report.righeNav.length, elementiTolti: report.elementiTolti,
  linkSistemati: report.linkSistemati.length, linkTolti: report.linkTolti, immaginiSpostate: report.immaginiSpostate.length,
  fileModificati: tocca.size,
}, null, 1));
writeFileSync(join(riserva, 'report-pulizia.json'), JSON.stringify(report, null, 1));

if (applica) {
  const sposta = (rel) => {
    const da = join(radice, rel), a = join(riserva, rel);
    if (!existsSync(da)) return;
    mkdirSync(dirname(a), { recursive: true });
    renameSync(da, a);
  };
  for (const p of tocca) writeFileSync(join(C, p.col, `${p.id}.md`), `---\n${p.doc.toString({ lineWidth: 0, indentSeq: false }).trimEnd()}\n---\n${p.corpo}`);
  for (const p of via) sposta(`src/content/fasi/${p.id}.md`);
  for (const m of daSpostare) sposta(`public${m}`);
  console.log('Applicato. Pagine e immagini tolte sono in', riserva);
}
