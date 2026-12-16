# The Whole IED Catalogue — prototipo

Sito statico (Astro) con un editor visivo per studenti e docenti (in `/editor/`).
I contenuti sono file Markdown dentro `src/content/`, le immagini sono in `public/media/`:
nessun database e nessun servizio a pagamento. Il sito è leggibile anche fra dieci anni.

## Com'è organizzato

```
src/content/
  catalogo/   pagine dei docenti: corsi, anni accademici, guide, Design Week, recensioni
  progetti/   pagina principale di ogni progetto + IDENTITÀ VISIVA del progetto
  fasi/       sottopagine di progetto (Brainstorming, Personas…): ereditano l'identità
public/media/ immagini (WebP, max 1920 px)
src/editor/   l'editor (Puck): catalogo, progetti, area docenti, editor visivo
src/lib/identita.ts   preset e font disponibili
src/styles/sito.css   stile comune; dentro .progetto tutto passa dalle variabili --id-*
tools/migra_google_sites.py   conversione dall'export di Google Sites
```

Ogni pagina è fatta di **blocchi**: Righe e colonne, Testo, Immagine, Immagine + testo, Galleria, Video/embed.
Ogni blocco è una fascia che può avere uno sfondo predefinito (tenue, accento, scuro), un colore
a scelta, un'immagine di sfondo con overlay scuro e un colore del testo.

**Righe e colonne** è il blocco più libero (come il vecchio Google Sites): la riga è divisa in 12
parti, ogni colonna ha la sua larghezza e contiene testi (con dimensione, font, colore e allineamento),
immagini (con ritaglio, punto focale e ingrandimento), video, pulsanti e spazi.

## Identità di progetto

Nella scheda del progetto gli studenti scelgono un **preset** (IED — predefinito, IED Giallo, IED Nero,
Editoriale, Tech, Brutalista, Morbido) e poi cambiano solo quello che serve:

- font dei titoli e del testo, da una lista di 11 font ospitati dal sito (incluso Antarctica, il font IED), oppure caricando il proprio `.woff2`
- colori di sfondo, testo, accento, tenue, testo sulle fasce d'accento
- immagine di sfondo
- CSS avanzato, che viene applicato solo alle pagine di quel progetto (`@scope`)

L'identità vale per la pagina del progetto e per tutte le sue sottopagine.

## Provare in locale (sul Mac)

Serve Node.js 22 o più recente (https://nodejs.org).

```bash
cd catalogo-prototipo
npm install
npm run dev            # il sito su http://localhost:4321
```

L'editor è su **http://localhost:4321/editor/** (o dal link *Accedi / Modifica* in fondo al menu).
Le modifiche vengono scritte nei file e il sito in `npm run dev` si aggiorna da solo.

`PUBLIC_DEMO=1 npm run dev` mostra anche il pannellino "Prova un'identità" (solo per le demo).

## CMS: catalogo, struttura e editor visivo

Tutto da **http://localhost:4321/editor/** (sulle pagine del sito, in locale, c'è anche *✎ Modifica questa pagina*).

- **Catalogo**: corsi → anni → progetti. *+ Nuovo progetto* in ogni anno. L'ordine dei progetti si cambia dall'Area docenti.
- **Progetto**: l'albero delle pagine. Trascina una pagina sopra/sotto un'altra per spostarla,
  **al centro** di un'altra per farne una sottopagina. Per ogni pagina: *+* (sottopagina), *Modifica*, elimina
  (con le sue sottopagine). A destra: nome, autori, corso/anno (per spostare il progetto), elimina progetto.
- **Editor visivo** (Puck): sezioni a colonne, testi scritti sulla pagina, immagini dalla libreria o caricate,
  sfondi con immagine e overlay, ritaglio e punto focale; anteprima computer/tablet/telefono.
- **Stile del progetto** (nella schermata del progetto): punto di partenza, font (anche caricati), colori,
  con anteprima dal vivo e CSS avanzato.
- **Area docenti**: nuovo corso (con il primo anno), nuovi anni accademici, rinomina e riordina corsi e anni;
  copertina e testo di home e corsi; pagine libere (es. "Chi siamo") che vanno nel menu dopo i corsi.
  Si eliminano solo corsi e anni vuoti.

Home e pagine dei corsi si compongono da sole: la home mostra copertina, titolo, testo e i corsi;
ogni corso mostra i suoi anni accademici (dal più recente) e sotto ognuno i progetti.
Gli anni non sono più pagine a sé: i vecchi indirizzi portano alla sezione nella pagina del corso.

Tutte le operazioni sono in `integrations/operazioni.mjs` e lavorano su un "archivio": in locale sono i file
del computer (`integrations/editor-locale.mjs`), online saranno i file su GitHub tramite il servizio di accesso
Google (prossimo passo). L'interfaccia è in `src/editor/`; colori e font in `src/editor/tema.css`
(le variabili di Puck vestite IED, usate anche dalle altre schermate).

## Accessibilità

Controllata con axe-core (WCAG 2.1 AA) su home, corsi e pagine di progetto, da computer e da telefono:
la cornice del sito non ha errori. Ci sono: link "Vai al contenuto", focus visibile, menu laterale con
pulsanti per aprire le sottovoci, pulsante del menu su telefono utilizzabile da tastiera (Esc chiude),
rosso IED #e30613 (contrasto 4,9:1 sul bianco), testo alternativo facoltativo per ogni immagine.
Restano da sistemare, nei contenuti dei singoli progetti, alcuni testi chiari su sfondo bianco
(l'editor ora avvisa quando un colore si legge poco).

## Pulizia dei contenuti migrati

`node tools/pulizia_contenuti.mjs . ../catalogo-rimossi` mostra cosa cambierebbe; con `--applica` lo fa:
toglie le pagine playground dei singoli studenti (e i link), le vecchie righe "Prev / Next" del Google Site,
e trasforma i vecchi link `Pagina.html` in indirizzi del sito. Pagine e immagini tolte vengono spostate
nella cartella di riserva, non cancellate. È già stata applicata una volta (dicembre 2026).

## Migrare tutto il Google Site

```bash
python3 -m pip install beautifulsoup4 pillow pillow-heif
python3 tools/migra_google_sites.py "<cartella Takeout>/…/DRAFT" _import --immagini
```

Poi copia `_import/catalogo`, `_import/progetti` e `_import/fasi` in `src/content/`
e `_import/media` in `public/media/`. In `_import/report.json` ci sono gli embed
da ricontrollare. Dettagli in `docs/MIGRAZIONE.md`.

## Messa online

Vedi `docs/SETUP.md`.

## Design system IED

Lo stile di default segue www.ied.it: font Antarctica (`public/fonts/antarctica/`),
nero su bianco, rosso IED `#FF3232`, rosa `#FFCCFF` e giallo `#FFFF96` per le fasce,
pulsanti a pillola, etichette piccole in maiuscolo. Logo ufficiale in `public/logo/`
(nero, rosso, bianco). Antarctica è un font commerciale (Newglyph): verificare che la
licenza web di IED copra anche questo sito. Se non la copre, cancellare la cartella
`public/fonts/antarctica`: il sito usa da solo **Archivo** (Google Font, licenza OFL),
il sostituto più vicino, già ospitato in `public/fonts/archivo`.

## Novità dell'editor (dicembre 2026)

- **ITA / EN**: lo switch in alto a destra traduce tutta l'interfaccia dell'editor. La scelta resta salvata nel browser.
- **Accessi** (Area docenti, solo admin): incolli più indirizzi separati da spazio, virgola o tab. Gli studenti si aggiungono con l'anno, i docenti come editor o admin. Entra solo chi è in lista o è stato approvato. L'elenco sta in `.accessi/utenti.json`, fuori dal repository.
- **Ordine dei progetti**: si cambia solo dall'Area docenti, dove puoi anche spostare un progetto in un altro corso o anno.
- **Sito pubblico**: ogni immagine ha un pulsante in basso a sinistra per vederla intera. In fondo al menu c'è "Accedi / Modifica".
- **Immagini ingrandibili**: in ogni blocco con immagini c'è l'opzione *Si può ingrandire sul sito* (Sì/No, di base No).
- **Tela dell'editor**: usa `public/editor-tela/`, generata da `scripts/prepara-anteprima.mjs` prima di `dev` e `build`.
- Il vecchio pannello Sveltia (`/admin`) è stato rimosso.

## Editor online (dicembre 2026)

- Online l'editor è su `/editor/`: si entra con Google (studenti `@ied.edu`, docenti `@faculty.ied.edu`), solo se l'indirizzo è nell'elenco degli accessi.
- I salvataggi vanno in una sala d'attesa e partono per GitHub tutti insieme ogni 30 secondi: il sito si aggiorna in circa un minuto.
- Area docenti → *Pubblicazione*: stato del sito e, per gli admin, *Pubblica ora*.
- In locale (`npm run dev`) non cambia niente.
- Dettagli e impostazione in `docs/SETUP.md`.
