// Regole comuni dell'editor online: chi può cambiare quali file, quali file si possono caricare.
// Le usa il servizio online (worker/catalogo.mjs). Niente dipendenze: gira ovunque.

export const ID_PROGETTO = /^[a-z0-9][a-z0-9_-]*$/i;

export const IMMAGINI = ['.webp', '.jpg', '.jpeg', '.png', '.gif', '.svg', '.avif'];
export const DOCUMENTI = ['.pdf', '.zip', '.ppt', '.pptx', '.key', '.doc', '.docx', '.xls', '.xlsx', '.odt', '.odp', '.ods', '.txt', '.csv', '.mp3', '.mp4', '.mov', '.fig', '.ai', '.psd', '.indd', '.epub'];
export const FONT = ['.woff2', '.woff', '.ttf', '.otf'];
export const MAX_FILE = 20 * 1024 * 1024;       // 20 MB per file caricato
export const MAX_PAGINA = 2 * 1024 * 1024;      // 2 MB per una pagina (testo)

export const estensione = (nome) => { const m = String(nome).toLowerCase().match(/\.[a-z0-9]+$/); return m ? m[0] : ''; };

// nome di file pulito: "Foto Finale (2).JPG" → "foto-finale-2"
export const nomePulito = (nome) => (String(nome).replace(/\.[^.]+$/, '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'file').slice(0, 60);

// cartella e controlli per un file caricato
export function controllaCaricamento({ progetto, nome, uso, peso }) {
  if (!ID_PROGETTO.test(progetto ?? '')) throw new Error('Progetto non valido');
  const est = estensione(nome);
  const immagine = IMMAGINI.includes(est);
  if (uso === 'file') { if (!DOCUMENTI.includes(est) && !immagine) throw new Error(`I file ${est || 'senza estensione'} non si possono caricare`); }
  else if (!immagine && !FONT.includes(est)) throw new Error('Qui si possono caricare solo immagini e font');
  if (peso > MAX_FILE) throw new Error(`Il file pesa ${(peso / 1048576).toFixed(1)} MB: il massimo è 20 MB`);
  const cartella = uso === 'file' ? 'file' : uso === 'anteprima' ? 'anteprima' : 'caricate';
  return { est, cartella, base: nomePulito(nome) };
}

// può questo ruolo creare o cambiare questo file?
//   studenti: pagine dei progetti e file caricati
//   docenti (editor, admin): anche corsi, anni e pagine del sito
const PAGINA = /^src\/content\/(progetti|fasi|catalogo)\/[a-z0-9][a-z0-9_-]*\.md$/i;
const MEDIA = /^public\/media\/[a-z0-9][a-z0-9_-]*\/(caricate|file|anteprima)\/[a-z0-9][a-z0-9._-]*$/i;

export function puoScrivere(ruolo, percorso, { elimina = false } = {}) {
  if (!ruolo) return false;
  const docente = ruolo === 'editor' || ruolo === 'admin';
  const m = percorso.match(PAGINA);
  if (m) {
    if (m[1] === 'catalogo') return docente;
    if (m[1] === 'progetti' && elimina) return docente; // eliminare un progetto intero: solo docenti
    return true;
  }
  if (MEDIA.test(percorso)) return true;
  return false;
}

// controllo leggero di una pagina prima di salvarla: deve avere l'intestazione YAML
export function controllaPagina(testo) {
  if (typeof testo !== 'string') throw new Error('Pagina non valida');
  if (testo.length > MAX_PAGINA) throw new Error('La pagina è troppo grande');
  if (!/^---\r?\n[\s\S]*?\r?\n---(\r?\n|$)/.test(testo)) throw new Error('Pagina rovinata: manca l\'intestazione');
  if (!/^titolo:/m.test(testo.split(/\r?\n---/)[0])) throw new Error('La pagina ha bisogno di un titolo');
}
