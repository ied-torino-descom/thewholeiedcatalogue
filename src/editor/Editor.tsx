// Editor visivo delle pagine di progetto (Puck).
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { Puck, ActionBar, createUsePuck, type Data } from '@puckeditor/core';
import '@puckeditor/core/no-external.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import './tema.css';
import { impostaTavolozza, coloriIdentita, TEMA_IED } from './tavolozza';
import './editor.css';
import Catalogo from './Catalogo';
import Progetto from './Progetto';
import Docenti from './Docenti';
import { chiedi, ONLINE } from './api';
import { creaConfig } from './config';
import { paginaInPuck, puckInPagina } from './conversione';
import { contesto } from './campi';
import { t, lingua } from './lingua';
import { SceltaLingua, Uscita } from './Barra';
import { StatoPubblicazione } from './Pubblicazione';

const usePuck = createUsePuck();

const dizionarioIT = {
  'header-publish': 'Salva', 'header-undo': 'annulla', 'header-redo': 'ripeti',
  'header-toggle-leftsidebar': 'Mostra/nascondi blocchi', 'header-toggle-rightsidebar': 'Mostra/nascondi impostazioni',
  'action-selectparent': 'Seleziona il contenitore', 'action-drag': 'Trascina per spostare', 'action-duplicate': 'Duplica', 'action-delete': 'Elimina',
  'label-page': 'Pagina', 'label-component': 'Elemento',
  'outline-empty': 'Nessun elemento', 'outline-header-title': 'Struttura', 'outline-header-collapseall': 'Chiudi tutto',
  'outline-item-duplicate': 'Duplica', 'outline-item-delete': 'Elimina', 'outline-item-collapse': 'Chiudi', 'outline-item-expand': 'Apri',
  'drawer-category-other': 'Altro', 'field-arrayitem-summary': 'Elemento {index}', 'field-arrayitem-duplicate': 'Duplica', 'field-arrayitem-delete': 'Elimina',
  'field-richtext-bold': 'Grassetto', 'field-richtext-italic': 'Corsivo', 'field-richtext-underline': 'Sottolineato', 'field-richtext-strikethrough': 'Barrato',
  'field-richtext-blockquote': 'Citazione', 'field-richtext-list-bullet': 'Elenco puntato', 'field-richtext-list-ordered': 'Elenco numerato',
  'field-richtext-select': 'Stile', 'field-richtext-headingselect-2': 'Titoletto', 'field-richtext-headingselect-3': 'Titoletto piccolo',
  'field-richtext-listselect-bullet': 'Elenco puntato', 'field-richtext-listselect-ordered': 'Elenco numerato',
  'viewport-zoom-in': 'Ingrandisci', 'viewport-zoom-out': 'Rimpicciolisci', 'viewport-zoom-auto': '{zoom}% (auto)', 'viewport-switch': 'Vedi come {label}',
  'plugin-blocks': 'Blocchi', 'plugin-outline': 'Struttura', 'plugin-fields': 'Impostazioni', 'plugin-components': 'Blocchi', 'loader-loading': 'caricamento',
};

// in inglese Puck usa già i suoi testi originali
const dizionario = lingua === 'en' ? { 'header-publish': 'Save', 'plugin-blocks': 'Blocks', 'plugin-fields': 'Settings', 'plugin-components': 'Blocks' } : dizionarioIT;

const viewports = [
  { width: 1100, height: 'auto' as const, label: t('Computer'), icon: 'Monitor' as const },
  { width: 768, height: 'auto' as const, label: 'Tablet', icon: 'Tablet' as const },
  { width: 390, height: 'auto' as const, label: t('Telefono'), icon: 'Smartphone' as const },
];

// pulsante Salva con l'icona del floppy disk (al posto di quello di Puck, che ha il globo)
function BottoneSalva({ onSalva }: { onSalva: (d: Data) => void }) {
  const data = usePuck((s) => s.appState.data);
  return (
    <button type="button" className="bottone bottone--pieno bottone-salva" onClick={() => onSalva(data as Data)}>
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 3h11l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a1 2 0 0 1 1-2z M8 3v5h7V3 M7 21v-7h10v7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
      {t('Salva')}
    </button>
  );
}

// stile del sito dentro la tela dell'editor (e solo lì)
const STILI_TELA = ['/editor-tela/font.css', '/editor-tela/sito.css'];
const CSS_TELA = `
  body { background: #fff; }
  .editor-vuoto { padding: 28px 16px; border: 2px dashed rgba(0,0,0,.25); border-radius: 8px; text-align: center; font: 14px/1.4 system-ui, sans-serif; color: rgba(0,0,0,.55); background: rgba(255,255,255,.6); }
  .editor-spazio { background: repeating-linear-gradient(45deg, transparent 0 6px, rgba(0,0,0,.06) 6px 12px); }
  .riga:empty, .colonna:empty { outline: 1px dashed rgba(0,0,0,.2); }
  .colonna:empty { display: grid; place-items: center; min-height: 110px; outline: 2px dashed rgba(0,0,0,.18); outline-offset: -2px; border-radius: 8px; }
  .colonna:empty::before { content: '${t('Trascina qui un blocco').replace(/'/g, "\\'")}'; font: 15px/1.3 system-ui, sans-serif; color: rgba(0,0,0,.45); padding: 12px; text-align: center; }
  @media (max-width: 760px) { .editor-spaziatore { display: none; } }
  /* altezza minima delle sezioni (sul sito è uno stile in linea) */
  .riga--h-media { min-height: 320px !important; }
  .riga--h-alta { min-height: 480px !important; }
  .riga--h-schermo { min-height: 80vh !important; }
  /* le colonne non devono allungarsi: così l'allineamento verticale funziona come sul sito */
  .riga > .colonna { height: auto !important; align-self: auto !important; }
  /* spazio in fondo alla pagina dove lasciare i blocchi da aggiungere in coda */
  .editor-radice { padding-bottom: 8px; }
  .editor-radice::after { content: '${t('Trascina qui un blocco per aggiungerlo in fondo alla pagina').replace(/'/g, "\\'")}'; display: block; margin: 24px 48px 40px; padding: 36px 16px; border: 2px dashed rgba(0,0,0,.18); border-radius: 12px; text-align: center; font: 14px/1.4 system-ui, sans-serif; color: rgba(0,0,0,.45); }
  /* un blocco lasciato sulla pagina fuori da una sezione ha lo stesso margine laterale delle sezioni
     (sul sito diventa una sezione da una colonna) */
  .editor-radice > :not(section):not([data-puck-line-placeholder]) { box-sizing: border-box; width: auto; max-width: none; margin: 20px max(48px, calc((100% - 980px) / 2)); }
  @media (max-width: 1024px) { .editor-radice > :not(section):not([data-puck-line-placeholder]) { margin-left: 28px; margin-right: 28px; } }
  @media (max-width: 640px) { .editor-radice > :not(section):not([data-puck-line-placeholder]) { margin-left: 20px; margin-right: 20px; } }
  /* trascinando un blocco: al posto della sola linea, un rettangolo rosso tratteggiato dove andrà a finire */
  [data-puck-line-placeholder] { --puck-line-placeholder-width: 44px; background: rgba(227, 6, 19, .07) !important; border: 2px dashed #e30613; border-radius: 8px !important; box-sizing: border-box; z-index: 5 !important; }
  .editor-automatico { padding: 40px 24px; border: 2px dashed rgba(0,0,0,.2); border-radius: 10px; text-align: center; font: 15px/1.5 system-ui, sans-serif; color: rgba(0,0,0,.6); }
`;

function Tela({ children, document: doc }: { children: any; document?: Document }) {
  useEffect(() => {
    if (!doc) return;
    for (const href of STILI_TELA) {
      if (doc.head.querySelector(`link[href="${href}"]`)) continue;
      const l = doc.createElement('link');
      l.rel = 'stylesheet'; l.href = href;
      doc.head.appendChild(l);
    }
    if (!doc.getElementById('css-tela')) {
      const s = doc.createElement('style');
      s.id = 'css-tela'; s.textContent = CSS_TELA;
      doc.head.appendChild(s);
    }
  }, [doc]);
  return <>{children}</>;
}

// Stato del salvataggio fuori da React: cambiarlo non deve ridisegnare l'editor
// (altrimenti il testo che stai scrivendo perde il cursore).
type Stato = '' | 'modificato' | 'salvataggio' | 'salvato' | 'errore';
const statoStore = {
  v: '' as Stato, ascolta: new Set<() => void>(),
  imposta(v: Stato) { if (v !== this.v) { this.v = v; this.ascolta.forEach((f) => f()); } },
};
let caricato = false;
// tavolozza dei selettori di colore: per i progetti segue l'identità anche mentre la si cambia
let tavolozzaDaIdentita = false;
const segnaModifica = (data?: any) => {
  if (caricato) statoStore.imposta('modificato');
  if (tavolozzaDaIdentita && data?.root?.props?.identita) impostaTavolozza(coloriIdentita(data.root.props.identita));
};
const iscriviti = (f: () => void) => { statoStore.ascolta.add(f); return () => statoStore.ascolta.delete(f); };
const useStato = () => useSyncExternalStore(iscriviti, () => statoStore.v);
const ETICHETTE: Record<Stato, string> = { modificato: t('Modifiche non salvate'), salvataggio: t('Salvataggio…'), salvato: t('Salvato'), errore: t('Errore nel salvataggio'), '': '' };
const EtichettaStato = () => { const s = useStato(); return <span className={`editor-stato editor-stato--${s}`} role="status">{ETICHETTE[s]}</span>; };

type Risposta = { dati: any; progetto: string; titoloProgetto: string; autori: string[]; identita: any };

function Pagina({ col, id }: { col: 'progetti' | 'fasi' | 'catalogo'; id: string }) {
  const [r, setR] = useState<Risposta | null>(null);
  const [errore, setErrore] = useState('');

  useEffect(() => {
    chiedi('pagina', undefined, `?c=${col}&id=${encodeURIComponent(id)}`)
      .then((j) => {
        contesto.progetto = j.progetto;
        contesto.pagine = j.pagine ?? [];
        tavolozzaDaIdentita = col !== 'catalogo';
        impostaTavolozza(col === 'catalogo' ? TEMA_IED() : coloriIdentita(j.identita));
        setR(j); setTimeout(() => { caricato = true; }, 1500);
      })
      .catch((e) => setErrore(String(e.message ?? e)));
  }, [col, id]);

  useEffect(() => {
    const avvisa = (e: BeforeUnloadEvent) => { if (statoStore.v === 'modificato') { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', avvisa);
    return () => window.removeEventListener('beforeunload', avvisa);
  }, []);

  const tipo = col === 'progetti' ? 'progetto' : col === 'catalogo' ? 'catalogo' : 'fase';
  const config = useMemo(() => (r ? creaConfig(tipo, r.titoloProgetto, r.autori, { id, tipo_pagina: r.dati.tipo_pagina }) : null), [r, tipo]);
  const dati = useMemo(() => (r ? paginaInPuck(r) : null), [r]);
  const url = r ? (col === 'progetti' ? `/progetti/${id}/` : col === 'catalogo' ? `/${id}/` : `/progetti/${r.progetto}/${id}/`) : '/';
  const indietro = col === 'catalogo' ? { href: '/editor/?area=docenti', testo: t('Area docenti') } : { href: `/editor/?progetto=${r?.progetto}`, testo: t('Pagine del progetto') };

  const overrides = useMemo(() => ({
    iframe: Tela as any,
    // barra delle azioni compatta, senza il nome dell'elemento: copre meno il testo vicino
    actionBar: ({ children, parentAction, dragHandle }: any) => <ActionBar>{dragHandle}{parentAction}{children}</ActionBar>,
    // barra in alto: "← Pagine del progetto" (o "Area docenti") a sinistra, poi la barra di Puck
    header: ({ children }: any) => (
      <div className="editor-testata">
        <a className="bottone editor-testata__indietro" href={indietro.href}>← {indietro.testo}</a>
        <div className="editor-testata__puck">{children}</div>
      </div>
    ),
    // a destra: pubblicazione, sito, lingua, uscita; "Salvato" subito accanto a "Salva"
    headerActions: () => (
      <>
        <StatoPubblicazione />
        <a className="bottone" href={url} target="_blank" rel="noopener">{t('Vedi sul sito')} ↗</a>
        <SceltaLingua />
        <Uscita />
        <span className="editor-salva"><EtichettaStato /><BottoneSalva onSalva={salva} /></span>
      </>
    ),
  }), [url, indietro.href]);

  async function salva(data: Data) {
    const { campi, identita } = puckInPagina(data);
    if (!campi.titolo?.trim()) { alert(t('La pagina ha bisogno di un titolo.')); return; }
    statoStore.imposta('salvataggio');
    try {
      await chiedi('pagina', { campi, identita }, `?c=${col}&id=${encodeURIComponent(id)}`);
      statoStore.imposta('salvato');
    } catch (e: any) {
      statoStore.imposta('errore');
      alert(`${t('Non sono riuscito a salvare')}: ${e.message}`);
    }
  }

  if (errore) return <div className="schermata"><p className="errore">{t('Non riesco ad aprire la pagina')}: {errore}</p><a href="/editor/">← {t('Area studenti')}</a></div>;
  if (!config || !dati) return <div className="schermata"><p className="tenue">{t('Caricamento…')}</p></div>;

  return (
    <Puck
      config={config}
      data={dati as any}
      onPublish={salva}
      onChange={segnaModifica}
      dictionary={dizionario as any}
      viewports={viewports}
      headerTitle={r!.dati.titolo}
      headerPath={r!.titoloProgetto}
      overrides={overrides}
      // maniglia per trascinare nella barra del blocco selezionato: serve per i testi, dove il clic entra nella modifica
      dnd={{ enableDragHandle: true } as any}
    />
  );
}

function Schermo() {
  const q = new URLSearchParams(window.location.search);
  const [col, id] = (q.get('pagina') ?? '').split('/');
  if ((col === 'progetti' || col === 'fasi' || col === 'catalogo') && id) return <Pagina col={col} id={id} />;
  if (q.get('progetto')) return <Progetto id={q.get('progetto')!} />;
  if (q.get('area') === 'docenti') return <Docenti />;
  return <Catalogo />;
}

export default function Editor() {
  return <div className="cms"><Schermo /></div>;
}
