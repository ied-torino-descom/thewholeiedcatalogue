# Messa online

Una volta sola, circa un'ora di lavoro.

## 1. Repository su GitHub

1. Crea un'organizzazione GitHub gratuita (es. `ied-torino-descom`). Il proprietario sei tu.
2. Pubblica questa cartella come repository **pubblico** (con GitHub Desktop: *Add existing repository* → *Publish repository*).
   Il ramo principale si chiama `main`.
3. La cartella `.accessi/` (indirizzi email) non viene mai caricata: è esclusa da `.gitignore`.

## 2. Pubblicazione su Cloudflare

Cloudflare → *Workers & Pages* → *Create* → *Import a repository* → scegli il repository.
- Build command: `npm run build`
- Deploy command: `npx wrangler deploy` (legge `wrangler.jsonc`)

A ogni modifica su `main` il sito si ricostruisce da solo. Indirizzo iniziale: `thewholeiedcatalogue.<account>.workers.dev`;
un dominio proprio si aggiunge dopo (*Settings → Domains & Routes*). Quando c'è il dominio, aggiornalo in `astro.config.mjs` (`site`).
Limiti del piano gratuito: 20.000 file, 25 MB per file.

Finché l'editor online non è attivo, il sito pubblicato non mostra *Accedi / Modifica* e `/editor/` dice che arriva presto.
Si attiva con la variabile `PUBLIC_EDITOR_ONLINE=1` nelle impostazioni di build.

## 3. Accesso con Google (da fare)

L'editor online salverà su GitHub tramite un piccolo servizio su Cloudflare Workers con login Google:
studenti `@ied.edu`, docenti `@faculty.ied.edu`. Chi può entrare si decide dall'Area docenti (Accessi).
Servono un account GitHub (organizzazione), uno Cloudflare e un progetto Google Cloud per il login.

## 4. Ruoli

- **Studenti**: modificano i progetti. Entrano solo se sono nell'elenco degli accessi.
- **Docenti editor**: anche corsi, anni, ordine dei progetti e pagine del sito.
- **Admin**: anche gli accessi.
- Ogni modifica resta nella cronologia di Git e si può annullare.

## 5. Regole d'uso per gli studenti

- **Video:** solo come link (Vimeo o YouTube), mai caricati nel sito.
- **Immagini:** JPG o PNG fino a circa 3 MB. Il sito le ottimizza.
- **Font:** solo con licenza per il web (Google Fonts, Fontshare, licenza OFL, o licenza web acquistata).
- **Colori:** controllate che il testo si legga bene sullo sfondo.
