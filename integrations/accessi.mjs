// Chi può entrare nel CMS: studenti (per anno di corso) e docenti (editor o admin).
// Le email NON stanno nel repository (che è pubblico): in locale sono in .accessi/utenti.json,
// online staranno nell'archivio privato del servizio di accesso.
//
// Ruoli:  studente → modifica i progetti
//         editor   → docente: progetti + area docenti (corsi, anni, pagine del sito)
//         admin    → docente: tutto, compresa la gestione degli accessi
const RE_EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;
export const DOMINIO_STUDENTI = '@ied.edu';
export const DOMINI_DOCENTI = ['@faculty.ied.edu', '@ied.it'];

export function creaAccessi(archivio) {
  async function leggi() {
    const t = await archivio.leggi();
    const d = t ? JSON.parse(t) : {};
    return { utenti: d.utenti ?? [], richieste: d.richieste ?? [] };
  }
  const scrivi = (d) => archivio.scrivi(JSON.stringify(d, null, 1));

  // separa gli indirizzi incollati: spazi, virgole, punto e virgola, tab, a capo; accetta anche "Nome <email>"
  // le parole senza @ (nomi e cognomi incollati insieme agli indirizzi) vengono ignorate
  const separa = (testo) => String(testo ?? '').split(/[\s,;]+/).map((x) => x.replace(/^[<"'(]+|[>"')]+$/g, '').trim().toLowerCase()).filter((x) => x.includes('@'));

  async function aggiungi({ testo, tipo, anno, ruolo }) {
    const d = await leggi();
    const aggiunti = [], scartati = [], gia = [];
    for (const email of [...new Set(separa(testo))]) {
      if (!RE_EMAIL.test(email)) { scartati.push({ email, motivo: 'indirizzo non valido' }); continue; }
      if (tipo === 'studente' && !email.endsWith(DOMINIO_STUDENTI)) { scartati.push({ email, motivo: `gli studenti hanno un indirizzo ${DOMINIO_STUDENTI}` }); continue; }
      if (tipo === 'docente' && !DOMINI_DOCENTI.some((x) => email.endsWith(x))) { scartati.push({ email, motivo: `i docenti hanno un indirizzo ${DOMINI_DOCENTI.join(' o ')}` }); continue; }
      const esistente = d.utenti.find((u) => u.email === email);
      const nuovo = tipo === 'studente'
        ? { email, ruolo: 'studente', anno: anno || '', aggiunto: new Date().toISOString().slice(0, 10) }
        : { email, ruolo: ruolo === 'admin' ? 'admin' : 'editor', aggiunto: new Date().toISOString().slice(0, 10) };
      if (esistente) { Object.assign(esistente, nuovo, { aggiunto: esistente.aggiunto }); gia.push(email); }
      else { d.utenti.push(nuovo); aggiunti.push(email); }
      d.richieste = d.richieste.filter((r) => r.email !== email);
    }
    await scrivi(d);
    return { aggiunti, aggiornati: gia, scartati };
  }

  async function modifica({ email, ruolo, anno }) {
    const d = await leggi();
    const u = d.utenti.find((x) => x.email === email);
    if (!u) throw new Error('Indirizzo non trovato');
    if (ruolo) {
      if (u.ruolo === 'studente' || ruolo === 'studente') throw new Error('Il ruolo si cambia solo tra docenti (editor / admin)');
      if (u.ruolo === 'admin' && ruolo !== 'admin' && d.utenti.filter((x) => x.ruolo === 'admin').length === 1) throw new Error('Serve almeno un admin');
      u.ruolo = ruolo;
    }
    if (anno !== undefined && u.ruolo === 'studente') u.anno = anno;
    await scrivi(d);
  }

  async function rimuovi({ email }) {
    const d = await leggi();
    const u = d.utenti.find((x) => x.email === email);
    if (u?.ruolo === 'admin' && d.utenti.filter((x) => x.ruolo === 'admin').length === 1) throw new Error('Non puoi togliere l\'ultimo admin');
    d.utenti = d.utenti.filter((x) => x.email !== email);
    d.richieste = d.richieste.filter((x) => x.email !== email);
    await scrivi(d);
  }

  // chi prova a entrare senza essere in elenco lascia una richiesta (la userà il login)
  async function richiedi({ email, nome }) {
    const d = await leggi();
    email = String(email).toLowerCase();
    if (d.utenti.some((u) => u.email === email) || d.richieste.some((r) => r.email === email)) return;
    d.richieste.push({ email, nome: nome ?? '', data: new Date().toISOString().slice(0, 10) });
    await scrivi(d);
  }

  async function ruoloDi(email) {
    const d = await leggi();
    return d.utenti.find((u) => u.email === String(email).toLowerCase())?.ruolo ?? null;
  }

  return { leggi, aggiungi, modifica, rimuovi, richiedi, ruoloDi };
}
