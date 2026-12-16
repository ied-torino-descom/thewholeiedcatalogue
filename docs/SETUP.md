# Messa online

Una volta sola, circa un'ora di lavoro.

## 1. Repository su GitHub

1. Crea un'organizzazione GitHub gratuita (es. `ied-torino-descom`). Il proprietario sei tu.
2. Pubblica questa cartella come repository **pubblico** (con GitHub Desktop: *Add existing repository* → *Publish repository*).
   Il ramo principale si chiama `main`.
3. La cartella `.accessi/` (indirizzi email) non viene mai caricata: è esclusa da `.gitignore`.

## 2. Pubblicazione

Il sito lo costruisce **GitHub Actions** (`.github/workflows/pubblica.yml`, gratuito sui repository pubblici)
e lo mette online su **Cloudflare** con `npx wrangler deploy` (legge `wrangler.jsonc`).
Parte da solo a ogni modifica di `main` e quando un admin preme *Pubblica ora* nell'Area docenti.
Una pubblicazione alla volta: se ne arrivano altre nel frattempo, resta in coda solo l'ultima.

Segreti del repository (GitHub → Settings → Secrets and variables → Actions):
- `CLOUDFLARE_API_TOKEN`: token Cloudflare con il modello *Edit Cloudflare Workers*
- `CLOUDFLARE_ACCOUNT_ID`: l'ID dell'account Cloudflare

La costruzione automatica di Cloudflare (Workers Builds) va **scollegata**, altrimenti il sito si costruisce due volte.

## 3. Editor online e accesso con Google

Il servizio online è in `worker/`:
- `index.mjs`: accesso con Google (cookie firmato, 7 giorni), richieste dell'editor
- `catalogo.mjs`: la "sala d'attesa" (Durable Object): elenco accessi privato, salvataggi in attesa,
  un commit su GitHub ogni 30 secondi con le modifiche di tutti, *Pubblica ora*
- `github.mjs`: lettura dei contenuti e commit (GraphQL)

Le operazioni sulle pagine girano nel browser (`src/editor/online.ts`); il servizio controlla chi può cambiare cosa
(`integrations/regole.mjs`): studenti → pagine dei progetti e file caricati; docenti → anche corsi, anni e pagine del sito.

Su Cloudflare (Worker → Settings → Variables and secrets), tipo **Secret**:
- `GOOGLE_CLIENT_SECRET`: dal client OAuth di Google Cloud
- `GITHUB_TOKEN`: token *fine-grained* solo per questo repository, permessi *Contents: read and write* e *Actions: read and write*
- `SESSION_SECRET`: una frase lunga a caso (firma i cookie di accesso)

In `wrangler.jsonc` (non segreti): `GOOGLE_CLIENT_ID`, `ADMIN` (il primo admin), `GITHUB_REPO`.
Google Cloud: client OAuth di tipo *Web application*, redirect `https://<dominio>/auth/callback`.

Il token GitHub scade (al massimo dopo un anno): quando scade l'editor non salva più. Si rinnova su GitHub e si incolla di nuovo su Cloudflare.

Prove sul computer: `npm run build` con `PUBLIC_EDITOR_ONLINE=1`, poi `npx wrangler dev` con un file `.dev.vars`
(escluso dal repository) che contiene `PROVE_LOCALI=1` e gli altri valori: `/auth/prova?email=...` entra senza Google, solo su localhost.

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
