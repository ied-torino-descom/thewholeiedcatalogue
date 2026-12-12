# Migrazione dal Google Site — report

Export analizzato: Google Takeout del 10/12/2026, cartella `Copia di The Whole IED Catalogue/DRAFT`.

## In sintesi: i contenuti sono migrabili

| | Quantità | Esito |
|---|---|---|
| Pagine HTML | 198 | 197 convertite in automatico |
| Struttura del menu | 6 livelli | ricostruita uguale (corso → anno → progetto → fase → sottopagina) |
| Voci di menu senza pagina (Brera, Tortona, 2025/26…) | 14 | ricreate come pagine indice automatiche |
| Testi (titoli, paragrafi, elenchi, grassetti, corsivi, link) | ~3.500 elementi | conservati |
| Immagini | 1.381 (839 MB) | ~136 MB dopo l'ottimizzazione in WebP (−84%) |
| Video e file incorporati da Google Drive | 18 | link conservati, vedi sotto |
| Embed senza indirizzo | 2 | da rifare a mano |
| Link esterni (Figma, Mureka, LinkedIn…) | 16 | conservati |

Risultato della conversione per tipo di blocco: 708 testi, 326 immagine+testo, 156 immagini,
139 gallerie, 17 embed.

## Cosa richiede attenzione

1. **L'export contiene solo la versione BOZZA (DRAFT)** del sito, non quella pubblicata.
   Se ci sono modifiche non pubblicate, finiranno nel nuovo sito. Conviene ricontrollare.
2. **Video su Google Drive (18):** restano incorporati da Drive, quindi dipendono
   dai permessi di condivisione e dall'account di chi li ha caricati. Nel tempo conviene
   spostarli su Vimeo o YouTube. Pagine: 7 Prototipo e test (Progetto Esempio),
   Benedetta Bruna, Gaia Roveglia, Elena Manzin, G5 - Prototipo, Sisence (Flusso,
   Prototipo, Prototipo mobile), Approfondimenti (3).
3. **Embed senza indirizzo (2):** `4ricercaquantitativa` (Bambini Sicuri) e `JY-Prototipo` (JOYN).
   Probabilmente codice HTML o prototipi incorporati: vanno ricaricati.
4. **Pagina fuori dal menu:** "Approfondimenti A.A. 2026/27" (pagina nascosta): va aggiunta a mano
   oppure collegata a un corso.
5. **Formati delle immagini:** 784 file `.jpg` in realtà sono PNG e 8 sono foto HEIC dell'iPhone.
   Lo script li converte tutti (per gli HEIC serve `pip install pillow-heif`).
6. **Ritagli delle immagini:** Google Sites ritaglia le immagini "al volo". Nel nuovo sito
   le immagini compaiono intere: nelle gallerie vengono ritagliate automaticamente in 4:3.
7. **Impaginazione:** le colonne libere di Google Sites diventano blocchi (immagine+testo,
   galleria…). La sequenza e le fasce colorate sono conservate, le posizioni al pixel no.
8. **Navigazione manuale** ("← Prev / Next →", "Esplora il progetto: …"): viene eliminata
   perché il nuovo sito la genera da solo.

## Peso e limiti

Tutto il sito attuale ottimizzato pesa circa 140 MB, ben dentro il limite di 1 GB di GitHub Pages.
Con questo ritmo un repository per anno accademico ha molto margine.

## Seconda fase: impaginazione fedele all'originale (11/12/2026)

La prima conversione prendeva solo i contenuti. La seconda ricostruisce anche l'impaginazione
che gli studenti avevano creato, misurando ogni pagina originale "disegnata" dal browser:

- griglia a 12 colonne di Google Sites → blocco **Righe e colonne** (larghezze e spazi identici);
- immagini di sfondo delle sezioni (269), con il velo scuro → `immagine_sfondo` e `velo`;
- ritagli e ingrandimenti delle immagini → `proporzione`, `posizione`, `zoom`;
- font, colori, dimensioni e allineamenti dei testi scelti dagli studenti
  (DM Sans, Montserrat, Inter, Unbounded, Helvetica Neue, EB Garamond, Arial);
- per ogni progetto, font e colore d'accento prevalenti diventano l'**identità** del progetto;
- l'intestazione originale (immagine + titolo) diventa la prima riga della pagina
  (`intestazione: nessuna`).

Le fasce rosa e rosse del vecchio tema del sito NON vengono copiate: diventano le fasce
"tenue" e "accento" dello stile IED.

Limiti noti: i caroselli di immagini mostrano solo la prima immagine; i colori di singole
parole dentro un paragrafo sono conservati come HTML nel testo.

Strumenti: `tools/estrai_layout.py` + `tools/estrai_layout.js` (misura, richiede Playwright),
`tools/converti_layout.py` (genera i blocchi).
