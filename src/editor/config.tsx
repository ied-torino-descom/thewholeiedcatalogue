// Configurazione dell'editor visivo: i blocchi disponibili e come appaiono.
// Le classi CSS sono le stesse del sito (src/styles/sito.css), così quello che vedi è quello che esce.
import { RichTextMenu, type Config } from '@puckeditor/core';
import { TextStyle, Color } from '@tiptap/extension-text-style';
import dati from '../lib/identita-dati.json';
import { cssIdentita } from '../lib/identita';
import { t } from './lingua';
import { Campioni } from './tavolozza';
import { campoLink, campoFormato, formatoDa, FORMATI_DIM, FORMATI_PROP, campoColore, campoCursore, campoLarghezza, campoImmagine, campoPunto, campoAllegato } from './campi';

const FONT: Record<string, string> = dati.font;
const PRESET = dati.preset as Record<string, { nome: string }>;
const opzioniFont = [{ label: t('Quello del progetto'), value: '' }, ...Object.keys(FONT).map((f) => ({ label: f, value: f }))];

// ---------------- utilità condivise con Blocchi.astro
const pulisci = (s?: string) => (s ?? '').replace(/[<>{};"]/g, '').trim();
const rapporto = (p?: string) => {
  const m = (p ?? '').match(/^\s*(\d+(?:\.\d+)?)\s*[/:x]\s*(\d+(?:\.\d+)?)\s*$/);
  return m ? `${m[1]} / ${m[2]}` : undefined;
};
function embedUrl(u: string) {
  try {
    const url = new URL(u);
    if (url.hostname.includes('youtube.com') && url.searchParams.get('v')) return `https://www.youtube-nocookie.com/embed/${url.searchParams.get('v')}`;
    if (url.hostname === 'youtu.be') return `https://www.youtube-nocookie.com/embed${url.pathname}`;
    if (url.hostname.includes('vimeo.com') && !url.hostname.startsWith('player')) return `https://player.vimeo.com/video${url.pathname}`;
    if (url.hostname.includes('drive.google.com')) return u.replace(/\/view.*$/, '/preview');
    if (url.hostname.includes('figma.com') && !url.hostname.startsWith('embed')) return `https://embed.figma.com${url.pathname}${url.search}&embed-host=catalogo`;
    return u;
  } catch { return u; }
}

type Fascia = { sfondo?: string; colore_sfondo?: string; immagine_sfondo?: string; velo?: number; colore_velo?: string; colore_testo?: string; allineamento?: string };

function attrFascia(tipo: string, f: Fascia = {}) {
  const preset = f.sfondo && f.sfondo !== 'nessuno' && !f.colore_sfondo ? f.sfondo : null;
  const fascia = f.colore_sfondo || preset || f.immagine_sfondo;
  const className = ['blocco', `blocco--${tipo}`, fascia && 'fascia', preset && `fascia--${preset}`, f.immagine_sfondo && 'fascia--immagine',
    f.colore_testo && 'testo-personalizzato', f.allineamento === 'centro' && 'centrato', f.allineamento === 'destra' && 'a-destra'].filter(Boolean).join(' ');
  const style: Record<string, string> = {};
  if (f.colore_sfondo) style.backgroundColor = pulisci(f.colore_sfondo);
  if (f.immagine_sfondo) {
    const v = f.velo ? Math.min(90, f.velo) / 100 : 0;
    const vc = f.colore_velo && /^#[0-9a-f]{6}$/i.test(f.colore_velo) ? f.colore_velo : '#000000';
    const rgba = `rgba(${parseInt(vc.slice(1, 3), 16)},${parseInt(vc.slice(3, 5), 16)},${parseInt(vc.slice(5, 7), 16)},${v})`;
    style.backgroundImage = `${v ? `linear-gradient(${rgba},${rgba}),` : ''}url("${pulisci(f.immagine_sfondo)}")`;
  }
  if (f.colore_testo) style.color = pulisci(f.colore_testo);
  return { className, style };
}

// ---------------- campi riutilizzati
const campiFascia = {
  type: 'object' as const, label: t('Sfondo della sezione'), collapsible: true, defaultExpanded: true,
  objectFields: {
    sfondo: { type: 'select' as const, label: t('Colore dal progetto'), options: [{ label: t('Nessuno'), value: '' }, { label: t('Tenue'), value: 'tenue' }, { label: t('Accento'), value: 'accento' }, { label: t('Scuro'), value: 'scuro' }] },
    colore_sfondo: campoColore(t('Colore libero')),
    immagine_sfondo: campoImmagine(t('Immagine di sfondo')),
    velo: campoCursore(t('Overlay scuro sull\'immagine'), 0, 90, '%', 5),
    colore_velo: campoColore(t('Colore dell\'overlay')),
    colore_testo: campoColore(t('Colore del testo')),
    allineamento: { type: 'radio' as const, label: t('Allineamento'), options: [{ label: t('Sinistra'), value: '' }, { label: t('Centro'), value: 'centro' }, { label: t('Destra'), value: 'destra' }] },
  },
};
const fasciaVuota: Fascia = { sfondo: '', colore_sfondo: '', immagine_sfondo: '', velo: 0, colore_velo: '', colore_testo: '', allineamento: '' };

// Il testo si scrive direttamente sulla pagina, con grassetto, corsivo, link, elenchi e colore.
const testoRicco = (label: string) => ({
  type: 'richtext' as const, label, contentEditable: true,
  options: { heading: { levels: [2, 3] as any }, codeBlock: false as const, code: false as const, textAlign: false as const, horizontalRule: false as const },
  tiptap: { extensions: [TextStyle, Color] },
  renderMenu: (p: any) => menuColore(p),
  renderInlineMenu: () => null,
});

// barra degli strumenti del testo: tutto su una riga (va a capo solo se manca spazio)
const menuColore = ({ editor }: any) => (
  <RichTextMenu>
    <RichTextMenu.Group>
      <RichTextMenu.HeadingSelect />
      <RichTextMenu.ListSelect />
    </RichTextMenu.Group>
    <RichTextMenu.Group>
      <RichTextMenu.Bold />
      <RichTextMenu.Italic />
      <RichTextMenu.Underline />
      <RichTextMenu.Strikethrough />
    </RichTextMenu.Group>
    <RichTextMenu.Group>
      <label className="menu-colore" title="Colore del testo selezionato">
        <span style={{ background: editor?.getAttributes('textStyle')?.color || 'currentColor' }} />
        <input type="color" onChange={(e) => editor?.chain().focus().setColor(e.target.value).run()} />
      </label>
      <button type="button" className="menu-colore__togli" title="Togli il colore" onClick={() => editor?.chain().focus().unsetColor().run()}>A̶</button>
    </RichTextMenu.Group>
    <RichTextMenu.Group>
      <Campioni valore={editor?.getAttributes('textStyle')?.color} scegli={(c) => editor?.chain().focus().setColor(c).run()} />
    </RichTextMenu.Group>
  </RichTextMenu>
);

const Vuoto = ({ testo }: { testo: string }) => <div className="editor-vuoto">{testo}</div>;

const STILI = [['piccolo', t('Piccolo')], ['normale', t('Normale')], ['medio', t('Medio')], ['grande', t('Grande')], ['titolo', t('Titolo')], ['titolo-xl', t('Titolo molto grande')]];
// colori scelti dall'utente: solo esadecimali validi
const coloreValido = (c?: string) => (c && /^#[0-9a-f]{3,8}$/i.test(c) ? c : undefined);
const coloriTestata = (sfondo?: string, testo?: string) => ({ backgroundColor: coloreValido(sfondo), color: coloreValido(testo) });
const coloriEvidenza = (sfondo?: string, testo?: string) => ({ background: coloreValido(sfondo), color: coloreValido(testo) });

const ELEMENTI = ['Testo', 'Immagine', 'Video', 'Pulsante', 'Spazio', 'Evidenza', 'File'];
const campoAlt = { type: 'text' as const, label: 'Alt Text' };
// sul sito: pulsante in basso a sinistra per vedere l'immagine intera
const campoIngrandibile = () => ({ type: 'radio' as const, label: t('Si può ingrandire sul sito'), options: [{ label: t('Sì'), value: 'si' }, { label: t('No'), value: 'no' }] });

// colonne uguali su 12: con 5 colonne restano 2 parti, che diventano un margine iniziale
const LARGHEZZE: Record<number, number[]> = { 1: [12], 2: [6, 6], 3: [4, 4, 4], 4: [3, 3, 3, 3], 5: [2, 2, 2, 2, 2], 6: [2, 2, 2, 2, 2, 2] };
let nId = 0;
// il campo "Formato" delle immagini scrive larghezza (dimensione) e ritaglio (proporzione)
function formatoImmagine(data: any, { changed }: any) {
  const p = data.props;
  if (!changed?.formato || !p.formato) return { ...data, props: { ...p, formato: formatoDa(p.dimensione, p.proporzione) } };
  if (p.formato === 'originale') return { ...data, props: { ...p, dimensione: '100', proporzione: '' } };
  const [d, f] = String(p.formato).split('-');
  return { ...data, props: { ...p, dimensione: FORMATI_DIM[d] ?? '100', proporzione: FORMATI_PROP[f] ?? '' } };
}
function dividiColonne(data: any, { changed }: any) {
  const p = data.props;
  const attuali: any[] = p.colonne ?? [];
  if (!changed?.numero_colonne || !p.numero_colonne) return { ...data, props: { ...p, numero_colonne: String(attuali.length || 1) } };
  const n = Number(p.numero_colonne);
  const L = LARGHEZZE[n];
  const colonne = attuali.slice(0, n).map((c, i) => ({ ...c, props: { ...c.props, larghezza: L[i], spazio_prima: n === 5 && i === 0 ? 1 : 0 } }));
  // gli elementi delle colonne in più finiscono nell'ultima colonna rimasta, così non si perde niente
  const avanzo = attuali.slice(n).flatMap((c) => c.props?.elementi ?? []);
  if (avanzo.length && colonne.length) colonne[colonne.length - 1] = { ...colonne[colonne.length - 1], props: { ...colonne[colonne.length - 1].props, elementi: [...(colonne[colonne.length - 1].props.elementi ?? []), ...avanzo] } };
  while (colonne.length < n) colonne.push({ type: 'Colonna', props: { id: `colonna-n${Date.now().toString(36)}-${nId++}`, larghezza: L[colonne.length], spazio_prima: n === 5 && colonne.length === 0 ? 1 : 0, elementi: [] } });
  return { ...data, props: { ...p, colonne } };
}
const BLOCCHI = ['Sezione', 'TestoSemplice', 'ImmagineGrande', 'MediaTesto', 'Galleria', 'VideoGrande'];

export function creaConfig(tipo: 'progetto' | 'fase' | 'catalogo', titoloProgetto: string, autori: string[], pagina: { id?: string; tipo_pagina?: string } = {}): Config {
  const catalogo = tipo === 'catalogo';
  const home = pagina.id === 'home-page';
  const tp = home ? 'home' : pagina.tipo_pagina ?? 'pagina';
  return {
    categories: {
      sezioni: { title: t('Sezioni'), components: ['Sezione'] },
      elementi: { title: t('Singoli blocchi'), components: ELEMENTI },
      pronti: { title: t('Preset'), components: ['TestoSemplice', 'ImmagineGrande', 'MediaTesto', 'Galleria', 'VideoGrande'], defaultExpanded: false },
      // la colonna nasce solo dal selettore "colonne uguali" della sezione
      nascosti: { components: ['Colonna'], visible: false },
    },
    root: {
      fields: {
        titolo: { type: 'text', label: home ? t('Nome nel menu') : tp === 'corso' ? t('Nome del corso') : t('Titolo della pagina') },
        // nelle pagine dei progetti non si sceglie il tipo di intestazione: restano immagine (facoltativa) e colori
        ...(home ? {} : { sottotitolo: { type: 'text', label: t('Sottotitolo') } }),
        copertina: campoImmagine(tipo === 'progetto' ? t('Copertina della pagina') : t('Copertina')),
        testata_sfondo: campoColore(t('Intestazione: colore di sfondo')),
        testata_testo: campoColore(t('Intestazione: colore del testo')),
        // le pagine dei progetti sono sempre visibili nel menu: la scelta resta solo per le pagine del catalogo
        ...(catalogo && !home ? { nascosta_menu: { type: 'radio', label: t('Nel menu laterale'), options: [{ label: t('Visibile'), value: false }, { label: t('Nascosta'), value: true }] } } : {}),
        ...(tipo === 'progetto' ? {
          identita: {
            type: 'object', label: t('Identità del progetto (vale per tutte le sue pagine)'), collapsible: true, defaultExpanded: false,
            objectFields: {
              preset: { type: 'select', label: t('Punto di partenza'), options: Object.entries(PRESET).map(([k, v]) => ({ label: v.nome, value: k })) },
              font_titoli: { type: 'select', label: t('Font dei titoli'), options: opzioniFont.map((o) => (o.value ? o : { ...o, label: t('Quello del punto di partenza') })) },
              font_testo: { type: 'select', label: t('Font del testo'), options: opzioniFont.map((o) => (o.value ? o : { ...o, label: t('Quello del punto di partenza') })) },
              accento: campoColore(t('Colore accento')),
              tenue: campoColore(t('Colore tenue')),
              sfondo: campoColore(t('Sfondo della pagina')),
              testo: campoColore(t('Colore del testo')),
              testo_su_accento: campoColore(t('Testo sopra l\'accento')),
            },
          },
        } : {}),
        blocchi: { type: 'slot', allow: [...BLOCCHI, ...ELEMENTI, 'Colonna'] },
      } as any,
      render: ({ titolo, sottotitolo, intestazione, copertina, identita, testata_sfondo, testata_testo, blocchi: Blocchi }: any) => catalogo ? (
        <div className={`pagina-catalogo pagina-catalogo--${tp}`}>
          {home ? (
            <header className={`eroe-home${coloreValido(testata_sfondo) ? ' eroe-home--sfondo' : ''}${coloreValido(testata_testo) ? ' eroe-home--testo' : ''}`} style={coloriTestata(testata_sfondo, testata_testo)}>
              {copertina ? <div className="eroe-home__img" style={{ backgroundImage: `url("${copertina}")` }} /> : <div className="editor-vuoto">Copertina della home: sceglila nel pannello a destra</div>}
              <div className="eroe-home__testo"><p className="eroe__sopra">IED · Design della Comunicazione</p><h1>The Whole IED Catalogue</h1></div>
            </header>
          ) : (
            <header className={`eroe eroe--catalogo${copertina ? ' eroe--immagine' : ''}`} style={{ ...coloriTestata(testata_sfondo, testata_testo), ...(copertina ? { backgroundImage: `linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.55)),url("${copertina}")` } : {}) }}>
              <div className="eroe__testo">{tp === 'corso' && <p className="eroe__sopra">Corso</p>}<h1>{titolo}</h1>{sottotitolo && <p className="eroe__sotto">{sottotitolo}</p>}</div>
            </header>
          )}
          <Blocchi minEmptyHeight={120} className="editor-radice" />
          {home && <div className="indice"><div className="editor-automatico">Qui il sito mostra da solo <strong>l'elenco dei corsi</strong> con le loro copertine, nell'ordine dell'Area docenti.</div></div>}
          {tp === 'corso' && <div className="indice"><div className="editor-automatico">Qui il sito mostra da solo <strong>gli anni accademici</strong> del corso e, sotto ognuno, <strong>i progetti</strong> con la loro immagine.</div></div>}
        </div>
      ) : (
        <div className="progetto">
          <style>{cssIdentita(identita, (h) => h)}</style>
          {intestazione !== 'nessuna' && (
            <header className={`eroe${copertina ? ' eroe--immagine' : ''}`} style={{ ...coloriTestata(testata_sfondo, testata_testo), ...(copertina ? { backgroundImage: `linear-gradient(rgba(0,0,0,.45),rgba(0,0,0,.45)),url("${copertina}")` } : {}) }}>
              <div className="eroe__testo">
                {tipo === 'fase' && <span className="eroe__progetto">{titoloProgetto}</span>}
                <h1>{titolo}</h1>
                {sottotitolo && <p className="eroe__sotto">{sottotitolo}</p>}
                {tipo === 'progetto' && autori.length > 0 && <p className="eroe__autori">{autori.join(' · ')}</p>}
              </div>
            </header>
          )}
          <Blocchi minEmptyHeight={240} className="editor-radice" />
        </div>
      ),
    },
    components: {
      // ================= sezioni e colonne
      Sezione: {
        label: t('Sezione a colonne'),
        inline: true,
        fields: {
          numero_colonne: { type: 'radio', label: t('Dividi in colonne uguali'), options: ['1', '2', '3', '4', '5', '6'].map((v) => ({ label: v, value: v })) },
          fascia: campiFascia,
          altezza: { type: 'select', label: t('Altezza minima'), options: [{ label: t('Automatica'), value: 'auto' }, { label: t('Media'), value: 'media' }, { label: t('Alta'), value: 'alta' }, { label: t('Tutto lo schermo'), value: 'schermo' }] },
          allineamento_verticale: { type: 'radio', label: t('Colonne allineate'), options: [{ label: t('In alto'), value: 'alto' }, { label: t('Al centro'), value: 'centro' }, { label: t('In basso'), value: 'basso' }] },
          colonne: { type: 'slot', allow: ['Colonna'] },
        } as any,
        resolveData: dividiColonne,
        defaultProps: {
          numero_colonne: '2', fascia: fasciaVuota, altezza: 'auto', allineamento_verticale: 'alto',
          colonne: [
            { type: 'Colonna', props: { larghezza: 6, spazio_prima: 0, elementi: [] } },
            { type: 'Colonna', props: { larghezza: 6, spazio_prima: 0, elementi: [] } },
          ],
        } as any,
        render: ({ fascia, altezza, allineamento_verticale, colonne: Colonne, puck }: any) => {
          const a = attrFascia('riga', fascia);
          return (
            <section ref={puck.dragRef} className={a.className} style={a.style}>
              <div className="blocco__interno">
                <Colonne className={`riga riga--${allineamento_verticale || 'alto'} riga--h-${altezza || 'auto'}`} minEmptyHeight={120} collisionAxis="x" />
              </div>
            </section>
          );
        },
      },

      Colonna: {
        label: t('Colonna'),
        inline: true,
        fields: {
          elementi: { type: 'slot', allow: ELEMENTI },
        } as any,
        defaultProps: { larghezza: 6, spazio_prima: 0, elementi: [] } as any,
        render: ({ larghezza, spazio_prima, elementi: Elementi, puck }: any) => {
          const span = Math.min(12, Math.max(1, larghezza || 6));
          const vuoto = Math.min(12 - span, spazio_prima || 0);
          return (
            <>
              {vuoto > 0 && <div className="editor-spaziatore" style={{ gridColumn: `span ${vuoto}` }} />}
              <Elementi ref={puck.dragRef} className="colonna" style={{ gridColumn: `span ${span}` }} minEmptyHeight={110} />
            </>
          );
        },
      },

      // ================= elementi dentro le colonne
      Testo: {
        label: t('Testo'),
        inline: true,
        fields: {
          corpo: testoRicco(t('Testo')),
          stile: { type: 'select', label: t('Dimensione'), options: STILI.map(([v, l]) => ({ value: v, label: l })) },
          font: { type: 'select', label: t('Font'), options: opzioniFont },
          colore: campoColore(t('Colore'), true),
          allineamento: { type: 'select', label: t('Allineamento'), options: [{ label: t('Come la sezione'), value: '' }, { label: t('Sinistra'), value: 'sinistra' }, { label: t('Centro'), value: 'centro' }, { label: t('Destra'), value: 'destra' }, { label: t('Giustificato'), value: 'giustificato' }] },
        } as any,
        defaultProps: { corpo: '<p>Scrivi qui</p>', stile: 'normale', font: '', colore: '', allineamento: '' } as any,
        render: ({ corpo, stile, font, colore, allineamento, puck }: any) => {
          const style: Record<string, string> = {};
          if (colore) style.color = pulisci(colore);
          if (font && FONT[font]) style.fontFamily = FONT[font];
          if (allineamento) style.textAlign = ({ sinistra: 'left', centro: 'center', destra: 'right', giustificato: 'justify' } as any)[allineamento];
          return <div ref={puck.dragRef} className={`el-testo el-testo--${stile || 'normale'}${colore ? ' el-testo--colore' : ''}`} style={style}>{corpo}</div>;
        },
      },

      Immagine: {
        label: t('Immagine'),
        inline: true,
        fields: {
          immagine: campoImmagine(t('Immagine')),
          alt: campoAlt,
          ingrandibile: campoIngrandibile(),
          formato: campoFormato(t('Formato')),
          posizione: campoPunto(t('Punto focale')),
          zoom: campoCursore(t('Ingrandimento'), 100, 300, '%', 5),
          didascalia: { type: 'text', label: t('Didascalia') },
          link: campoLink(t('Link (facoltativo)')),
        } as any,
        resolveData: formatoImmagine,
        defaultProps: { immagine: '', alt: '', ingrandibile: 'no', didascalia: '', formato: 'originale', dimensione: '100', proporzione: '', posizione: '', zoom: 100, link: '' } as any,
        render: ({ immagine, alt, didascalia, dimensione, proporzione, posizione, zoom, puck }: any) => {
          if (!immagine) return <div ref={puck.dragRef}><Vuoto testo={t('Immagine: sceglila nel pannello a destra')} /></div>;
          const r = rapporto(proporzione);
          const pos = pulisci(posizione) || '50% 50%';
          const z = zoom && zoom > 100 ? zoom / 100 : null;
          const style: any = r ? { aspectRatio: r, objectFit: 'cover', objectPosition: pos, ...(z ? { transform: `scale(${z})`, transformOrigin: pos } : {}) } : undefined;
          return (
            <figure ref={puck.dragRef} className={`el-immagine${z && r ? ' el-immagine--zoom' : ''}`} style={dimensione && dimensione !== '100' ? { width: `${dimensione}%`, marginInline: 'auto' } : undefined}>
              <img src={immagine} alt={alt ?? ''} style={style} draggable={false} />
              {didascalia && <figcaption>{didascalia}</figcaption>}
            </figure>
          );
        },
      },

      Video: {
        label: t('Video o embed'),
        inline: true,
        fields: {
          url: { type: 'text', label: t('Link (YouTube, Vimeo, Figma, Google Drive…)') },
          altezza: campoCursore(t('Altezza fissa (0 = formato 16:9)'), 0, 1000, ' px', 10),
        } as any,
        defaultProps: { url: '', altezza: 0 } as any,
        render: ({ url, altezza, puck }: any) => (
          url
            ? <div ref={puck.dragRef} className="el-embed" style={altezza ? { height: `${altezza}px` } : { aspectRatio: '16 / 9' }}><iframe src={embedUrl(url)} style={{ pointerEvents: puck.isEditing ? 'none' : undefined }} allowFullScreen title="Contenuto incorporato" /></div>
            : <div ref={puck.dragRef}><Vuoto testo={t('Video: incolla il link nel pannello a destra')} /></div>
        ),
      },

      Pulsante: {
        label: t('Pulsante'),
        inline: true,
        fields: { testo: { type: 'text', label: t('Testo'), contentEditable: true }, link: campoLink(t('Link')) } as any,
        defaultProps: { testo: t('Scopri di più'), link: '' } as any,
        render: ({ testo, puck }: any) => <p ref={puck.dragRef} className="el-pulsante"><a onClick={(e) => e.preventDefault()}>{testo}</a></p>,
      },

      Spazio: {
        label: t('Spazio vuoto'),
        inline: true,
        fields: { altezza: campoCursore(t('Altezza'), 8, 400, ' px', 4) } as any,
        defaultProps: { altezza: 24 } as any,
        render: ({ altezza, puck }: any) => <div ref={puck.dragRef} className={puck.isEditing ? 'editor-spazio' : undefined} style={{ height: `${altezza ?? 24}px` }} />,
      },

      Evidenza: {
        label: t('In evidenza'),
        inline: true,
        fields: {
          titolo: { type: 'text', label: t('Titoletto (facoltativo, es. Nota bene)'), contentEditable: true },
          corpo: testoRicco(t('Testo')),
          variante: { type: 'radio', label: t('Aspetto'), options: [{ label: t('Chiaro'), value: 'tenue' }, { label: t('Rosso pieno'), value: 'pieno' }] },
          sfondo: campoColore(t('Colore di sfondo (se vuoto: quello dell\'aspetto)')),
          testo: campoColore(t('Colore del testo (se vuoto: quello dell\'aspetto)')),
        } as any,
        defaultProps: { titolo: 'Nota bene', corpo: '<p>Scrivi qui il testo da mettere in evidenza.</p>', variante: 'tenue', sfondo: '', testo: '' } as any,
        render: ({ titolo, corpo, variante, sfondo, testo, puck }: any) => (
          <aside ref={puck.dragRef} className={`el-evidenza el-evidenza--${variante === 'pieno' ? 'pieno' : 'tenue'}${testo ? ' el-evidenza--testo' : ''}`} style={coloriEvidenza(sfondo, testo)}>
            {titolo && <p className="el-evidenza__titolo etichetta">{titolo}</p>}
            <div className="el-evidenza__testo">{corpo}</div>
          </aside>
        ),
      },

      File: {
        label: t('Materiale scaricabile'),
        inline: true,
        fields: {
          allegato: campoAllegato(t('File da scaricare')),
          titolo: { type: 'text', label: t('Titolo (se vuoto: il nome del file)'), contentEditable: true },
          descrizione: { type: 'textarea', label: t('Descrizione (facoltativa)') },
        } as any,
        defaultProps: { allegato: { file: '', peso: 0 }, titolo: '', descrizione: '' } as any,
        render: ({ allegato, titolo, descrizione, puck }: any) => {
          const f = allegato?.file;
          if (!f) return <div ref={puck.dragRef}><Vuoto testo={t('Materiale scaricabile: carica il file nel pannello a destra')} /></div>;
          const nome = f.split('/').pop();
          const est = (nome.split('.').pop() ?? '').toUpperCase();
          const peso = allegato.peso ? (allegato.peso > 1048576 ? `${(allegato.peso / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(allegato.peso / 1024))} KB`) : '';
          return (
            <div ref={puck.dragRef} className="el-file">
              <span className="el-file__icona">{est.slice(0, 4)}</span>
              <span className="el-file__testo"><strong>{titolo || nome}</strong>{descrizione && <span>{descrizione}</span>}<span className="el-file__info">{[est, peso].filter(Boolean).join(' · ')}</span></span>
              <span className="el-file__scarica">{t('Scarica')} ↓</span>
            </div>
          );
        },
      },

      // ================= blocchi pronti (quelli del pannello classico)
      TestoSemplice: {
        label: t('Testo a colonna unica'),
        inline: true,
        fields: { corpo: testoRicco(t('Testo')), fascia: campiFascia } as any,
        defaultProps: { corpo: '<h2>Titolo</h2><p>Scrivi qui</p>', fascia: fasciaVuota } as any,
        render: ({ corpo, fascia, puck }: any) => {
          const a = attrFascia('testo', fascia);
          return <section ref={puck.dragRef} className={a.className} style={a.style}><div className="blocco__interno"><div className="testo">{corpo}</div></div></section>;
        },
      },

      ImmagineGrande: {
        label: t('Immagine grande'),
        inline: true,
        fields: {
          immagine: campoImmagine(t('Immagine')),
          alt: campoAlt,
          ingrandibile: campoIngrandibile(),
          formato: campoFormato(t('Formato')),
          larghezza: { type: 'select', label: t('Larghezza massima'), options: [{ label: t('Area dei contenuti'), value: 'piena' }, { label: t('Come il testo'), value: 'testo' }, { label: t('Da bordo a bordo'), value: 'bordo' }] },
          didascalia: { type: 'text', label: t('Didascalia') },
          fascia: campiFascia,
        } as any,
        resolveData: formatoImmagine,
        defaultProps: { immagine: '', ingrandibile: 'no', formato: 'originale', dimensione: '100', larghezza: 'piena', proporzione: '', didascalia: '', fascia: fasciaVuota } as any,
        render: ({ immagine, alt, dimensione, larghezza, proporzione, didascalia, fascia, puck }: any) => {
          const a = attrFascia('immagine', fascia);
          const r = rapporto(proporzione);
          return (
            <section ref={puck.dragRef} className={a.className} style={a.style}>
              <div className="blocco__interno">
                {immagine ? (
                  <figure className={`immagine immagine--${larghezza || 'piena'}`} style={dimensione && dimensione !== '100' ? { width: `${dimensione}%` } : undefined}>
                    <img src={immagine} alt={alt ?? ''} style={r ? { aspectRatio: r, objectFit: 'cover' } : undefined} draggable={false} />
                    {didascalia && <figcaption>{didascalia}</figcaption>}
                  </figure>
                ) : <Vuoto testo={t('Immagine grande: sceglila nel pannello a destra')} />}
              </div>
            </section>
          );
        },
      },

      MediaTesto: {
        label: t('Immagine e testo affiancati'),
        inline: true,
        fields: {
          immagine: campoImmagine(t('Immagine')),
          alt: campoAlt,
          ingrandibile: campoIngrandibile(),
          lato_immagine: { type: 'radio', label: t('Immagine a'), options: [{ label: t('Sinistra'), value: 'sinistra' }, { label: t('Destra'), value: 'destra' }] },
          corpo: testoRicco(t('Testo')),
          fascia: campiFascia,
        } as any,
        defaultProps: { immagine: '', ingrandibile: 'no', lato_immagine: 'sinistra', corpo: '<p>Scrivi qui</p>', fascia: fasciaVuota } as any,
        render: ({ immagine, lato_immagine, corpo, fascia, puck }: any) => {
          const a = attrFascia('media_testo', fascia);
          return (
            <section ref={puck.dragRef} className={a.className} style={a.style}>
              <div className="blocco__interno">
                <div className={`media-testo media-testo--${lato_immagine || 'sinistra'}`}>
                  {immagine ? <img src={immagine} alt="" draggable={false} /> : <Vuoto testo={t('Immagine')} />}
                  <div className="testo">{corpo}</div>
                </div>
              </div>
            </section>
          );
        },
      },

      Galleria: {
        label: t('Galleria di immagini'),
        inline: true,
        fields: {
          colonne: campoCursore(t('Immagini per riga'), 1, 6),
          ingrandibile: campoIngrandibile(),
          elementi: {
            type: 'array', label: t('Immagini'),
            arrayFields: { immagine: campoImmagine(t('Immagine')), alt: campoAlt, didascalia: { type: 'text', label: t('Didascalia') } },
            defaultItemProps: { immagine: '', alt: '', didascalia: '' },
            getItemSummary: (e: any, i?: number) => e.didascalia || `Immagine ${(i ?? 0) + 1}`,
          },
          fascia: campiFascia,
        } as any,
        defaultProps: { colonne: 3, ingrandibile: 'no', elementi: [], fascia: fasciaVuota } as any,
        render: ({ colonne, elementi, fascia, puck }: any) => {
          const a = attrFascia('griglia', fascia);
          return (
            <section ref={puck.dragRef} className={a.className} style={a.style}>
              <div className="blocco__interno">
                {(elementi ?? []).length ? (
                  <div className="griglia" style={{ ['--colonne' as any]: colonne ?? 3 }}>
                    {elementi.map((e: any, i: number) => (
                      <figure key={i}>
                        {e.immagine ? <img src={e.immagine} alt="" draggable={false} /> : <Vuoto testo={t('Immagine')} />}
                        {e.didascalia && <figcaption>{e.didascalia}</figcaption>}
                      </figure>
                    ))}
                  </div>
                ) : <Vuoto testo={t('Galleria: aggiungi le immagini nel pannello a destra')} />}
              </div>
            </section>
          );
        },
      },

      VideoGrande: {
        label: t('Video grande'),
        inline: true,
        fields: {
          url: { type: 'text', label: t('Link (YouTube, Vimeo, Figma, Google Drive…)') },
          proporzione: { type: 'select', label: t('Formato'), options: ['16:9', '4:3', '1:1', '9:16'].map((v) => ({ value: v, label: v })) },
          fascia: campiFascia,
        } as any,
        defaultProps: { url: '', proporzione: '16:9', fascia: fasciaVuota } as any,
        render: ({ url, proporzione, fascia, puck }: any) => {
          const a = attrFascia('embed', fascia);
          return (
            <section ref={puck.dragRef} className={a.className} style={a.style}>
              <div className="blocco__interno">
                {url
                  ? <div className="embed" style={{ aspectRatio: (proporzione || '16:9').replace(':', ' / ') }}><iframe src={embedUrl(url)} style={{ pointerEvents: puck.isEditing ? 'none' : undefined }} allowFullScreen title="Contenuto incorporato" /></div>
                  : <Vuoto testo={t('Video: incolla il link nel pannello a destra')} />}
              </div>
            </section>
          );
        },
      },
    },
  } as Config;
}
