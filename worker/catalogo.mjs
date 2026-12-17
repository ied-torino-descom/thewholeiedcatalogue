// "Sala d'attesa" del catalogo (Durable Object, uno solo per tutto il sito).
// - tiene l'elenco di chi può entrare (privato, non va su GitHub)
// - riceve i salvataggi e i file caricati e li tiene in attesa
// - ogni 30 secondi manda tutto a GitHub in un solo commit (così non superiamo i limiti di GitHub)
// - "Pubblica ora": manda subito e avvia la costruzione del sito
// Il lavoro pesante (leggere e modificare le pagine) lo fa l'editor nel browser: qui solo controlli leggeri.
import { DurableObject } from 'cloudflare:workers';
import { creaAccessi } from '../integrations/accessi.mjs';
import { puoScrivere, controllaPagina, controllaCaricamento, MAX_FILE } from '../integrations/regole.mjs';
import * as gh from './github.mjs';

const ATTESA = 30 * 1000;           // ogni quanto mandiamo le modifiche a GitHub (al massimo 120 commit l'ora)
const CONTROLLO = 20 * 1000;        // ogni quanto guardiamo se su GitHub è cambiato qualcosa (es. modifiche dal Mac)
const PEZZO = 2 * 1024 * 1024;      // i file grandi stanno in pezzi da 2 MB
const LOTTO = 6 * 1024 * 1024;      // massimo per un singolo commit (GitHub non gradisce commit enormi)

const TIPI = { '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };

const json = (dati, stato = 200) => new Response(JSON.stringify(dati), { status: stato, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
const errore = (msg, stato = 400) => json({ errore: msg }, stato);
const testoInBase64 = (t) => { const b = new TextEncoder().encode(t); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };

export class Catalogo extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS modifiche (percorso TEXT PRIMARY KEY, tipo TEXT, testo TEXT, peso INTEGER, quando INTEGER, ruolo TEXT, versione INTEGER, inviata INTEGER DEFAULT 0)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS pezzi (percorso TEXT, n INTEGER, dati TEXT, PRIMARY KEY (percorso, n))`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS testi (oid TEXT PRIMARY KEY, testo TEXT)`); // pagine già lette da GitHub
    this.base = null;          // contenuti come sono su GitHub (in memoria)
    this.baseJSON = '';
    this.controllato = 0;
    this.inviando = null;
    this.accessi = creaAccessi({
      leggi: async () => this.kv('accessi'),
      scrivi: async (t) => this.kv('accessi', t),
    });
  }

  kv(k, v) {
    if (v === undefined) return this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]?.v ?? null;
    this.sql.exec('INSERT INTO kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v', k, v);
  }
  get testa() { return this.kv('testa'); }
  set testa(oid) { this.kv('testa', oid); }

  async ruoloDi(email) {
    if (!email) return null;
    if (email === String(this.env.ADMIN ?? '').toLowerCase()) return 'admin';
    return this.accessi.ruoloDi(email);
  }

  // ---------------------------------------------------------------- contenuti
  async caricaBase() {
    const usati = new Set();
    const b = await gh.leggiBase(this.env, {
      get: (oid) => { const t = this.sql.exec('SELECT testo FROM testi WHERE oid = ?', oid).toArray()[0]?.testo ?? null; if (t != null) usati.add(oid); return t; },
      set: (oid, testo) => { usati.add(oid); this.sql.exec('INSERT OR REPLACE INTO testi (oid, testo) VALUES (?, ?)', oid, testo); },
    });
    // teniamo solo i testi ancora in uso
    if (usati.size) { const tutti = this.sql.exec('SELECT oid FROM testi').toArray(); for (const r of tutti) if (!usati.has(r.oid)) this.sql.exec('DELETE FROM testi WHERE oid = ?', r.oid); }
    this.base = { oid: b.oid, file: b.file, media: new Set(b.media) };
    this.baseJSON = JSON.stringify(b);
    this.testa = b.oid;
    this.controllato = Date.now();
    // le modifiche già arrivate su GitHub ora sono nella base: non servono più
    for (const r of this.sql.exec('SELECT percorso FROM modifiche WHERE inviata = 1').toArray()) {
      this.sql.exec('DELETE FROM pezzi WHERE percorso = ?', r.percorso);
    }
    this.sql.exec('DELETE FROM modifiche WHERE inviata = 1');
  }

  async baseAggiornata() {
    if (!this.base) return this.caricaBase();
    if (Date.now() - this.controllato < CONTROLLO) return;
    this.controllato = Date.now();
    const t = await gh.testa(this.env);
    const inviate = this.sql.exec('SELECT COUNT(*) AS n FROM modifiche WHERE inviata = 1').one().n;
    // qualcuno ha cambiato il repository da fuori (es. dal Mac), o le modifiche già inviate sono tante: rileggiamo
    if (t !== this.testa || inviate > 40) await this.caricaBase();
  }

  esisteSuGithub(percorso) {
    const r = this.sql.exec('SELECT tipo, inviata FROM modifiche WHERE percorso = ?', percorso).toArray()[0];
    if (r?.inviata) return r.tipo !== 'via';
    if (percorso.startsWith('public/media/')) return this.base?.media.has(percorso.slice(6));
    return percorso in (this.base?.file ?? {});
  }

  // contenuti per l'editor: base di GitHub + modifiche in attesa (senza i dati dei file caricati)
  async archivio() {
    try { await this.baseAggiornata(); }
    catch (e) {
      // GitHub lento o fermo: se abbiamo già i contenuti, l'editor continua a lavorare con quelli
      if (!this.base) throw e;
      console.log('controllo GitHub non riuscito, uso i contenuti che ho', e.message);
    }
    const modifiche = this.sql.exec('SELECT percorso, tipo, testo, quando FROM modifiche ORDER BY quando').toArray()
      .map((r) => ({ percorso: r.percorso, tipo: r.tipo, testo: r.tipo === 'testo' ? r.testo : undefined, quando: r.quando }));
    return new Response(`{"base":${this.baseJSON},"modifiche":${JSON.stringify(modifiche)}}`, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
  }

  registra(percorso, tipo, testo, peso, ruolo, quando = Date.now()) {
    const v = (this.sql.exec('SELECT versione FROM modifiche WHERE percorso = ?', percorso).toArray()[0]?.versione ?? 0) + 1;
    this.sql.exec(`INSERT INTO modifiche (percorso, tipo, testo, peso, quando, ruolo, versione, inviata) VALUES (?, ?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT(percorso) DO UPDATE SET tipo = excluded.tipo, testo = excluded.testo, peso = excluded.peso, quando = excluded.quando, ruolo = excluded.ruolo, versione = excluded.versione, inviata = 0`,
      percorso, tipo, testo ?? null, peso ?? 0, quando, ruolo, v);
  }

  async programma() {
    const ora = await this.ctx.storage.getAlarm();
    if (!ora) await this.ctx.storage.setAlarm(Date.now() + (Number(this.env.ATTESA_MS) || ATTESA));
  }

  async scrivi(ruolo, { modifiche }) {
    if (!modifiche || typeof modifiche !== 'object') throw new Error('Niente da salvare');
    const voci = Object.entries(modifiche);
    if (voci.length > 200) throw new Error('Troppe modifiche in una volta');
    // prima tutti i controlli, poi si salva tutto insieme
    for (const [percorso, testo] of voci) {
      if (!puoScrivere(ruolo, percorso, { elimina: testo === null })) throw new Error(`Non puoi modificare ${percorso.replace(/^src\/content\//, '')}`);
      if (testo !== null) controllaPagina(testo);
    }
    // il "biglietto" è l'ora esatta registrata per queste modifiche: serve all'indicatore della pubblicazione
    const ora = Date.now();
    for (const [percorso, testo] of voci) {
      if (testo === null) {
        this.sql.exec('DELETE FROM pezzi WHERE percorso = ?', percorso);
        if (this.esisteSuGithub(percorso)) this.registra(percorso, 'via', null, 0, ruolo, ora);
        else this.sql.exec('DELETE FROM modifiche WHERE percorso = ?', percorso);
      } else this.registra(percorso, 'testo', testo, testo.length, ruolo, ora);
    }
    await this.programma();
    return { ok: true, biglietto: ora };
  }

  // file caricato: arriva già in base64 dal browser (che ha anche rimpicciolito le immagini)
  async carica(ruolo, q, b64) {
    const peso = Number(q.peso ?? 0);
    const { est, cartella, base } = controllaCaricamento({ progetto: q.p, nome: q.nome ?? 'file', uso: q.uso ?? '', peso });
    if (b64.length > Math.ceil(MAX_FILE / 3) * 4 + 8) throw new Error('Il file è troppo grande');
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(b64.slice(-64)) || !b64.length) throw new Error('File non valido');
    // per scegliere un nome libero bastano i contenuti che abbiamo già: niente richieste a GitHub
    if (!this.base) await this.caricaBase();
    let nome = `${base}${est}`, i = 2;
    const occupato = (n) => this.esisteSuGithub(`public/media/${q.p}/${cartella}/${n}`) || this.sql.exec('SELECT 1 FROM modifiche WHERE percorso = ?', `public/media/${q.p}/${cartella}/${n}`).toArray().length > 0;
    while (occupato(nome)) nome = `${base}-${i++}${est}`;
    const percorso = `public/media/${q.p}/${cartella}/${nome}`;
    if (!puoScrivere(ruolo, percorso)) throw new Error('Non puoi caricare qui');
    this.sql.exec('DELETE FROM pezzi WHERE percorso = ?', percorso);
    for (let n = 0, j = 0; j < b64.length; n++, j += PEZZO) this.sql.exec('INSERT INTO pezzi (percorso, n, dati) VALUES (?, ?, ?)', percorso, n, b64.slice(j, j + PEZZO));
    const ora = Date.now();
    this.registra(percorso, 'file', null, peso, ruolo, ora);
    await this.programma();
    return { percorso: `/media/${q.p}/${cartella}/${nome}`, peso, biglietto: ora };
  }

  b64Di(percorso) {
    return this.sql.exec('SELECT dati FROM pezzi WHERE percorso = ? ORDER BY n', percorso).toArray().map((r) => r.dati).join('');
  }

  // file caricato ma non ancora sul sito: lo mostriamo da qui
  fileInAttesa(percorso) {
    const r = this.sql.exec("SELECT tipo FROM modifiche WHERE percorso = ? AND tipo = 'file'", percorso).toArray()[0];
    if (!r) return new Response('', { status: 404 });
    const bin = atob(this.b64Di(percorso));
    const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    const est = (percorso.match(/\.[a-z0-9]+$/i)?.[0] ?? '').toLowerCase();
    return new Response(b, { headers: { 'Content-Type': TIPI[est] ?? 'application/octet-stream', 'Cache-Control': 'no-store' } });
  }

  // ---------------------------------------------------------------- invio a GitHub
  async alarm() {
    try { await this.invia(); }
    catch (e) {
      console.log('invio non riuscito', e.message);
      await this.ctx.storage.setAlarm(Date.now() + 60 * 1000); // riproviamo tra un minuto
    }
  }

  invia(opzioni = {}) {
    // un invio alla volta: chi arriva mentre stiamo inviando aspetta quello in corso
    this.inviando ??= this.inviaOra(opzioni).finally(() => { this.inviando = null; });
    return this.inviando;
  }

  async inviaOra({ saltaCostruzione = false } = {}) {
    let righe = this.sql.exec('SELECT percorso, tipo, testo, peso, ruolo, versione, quando FROM modifiche WHERE inviata = 0 ORDER BY quando').toArray();
    let commit = null;
    while (righe.length) {
      // un lotto alla volta, per non mandare commit troppo grandi
      const lotto = []; let peso = 0;
      for (const r of righe) { if (lotto.length && peso + r.peso > LOTTO) break; lotto.push(r); peso += r.peso; }
      righe = righe.slice(lotto.length);
      const aggiunte = [], eliminate = [];
      for (const r of lotto) {
        if (r.tipo === 'testo') aggiunte.push({ percorso: r.percorso, b64: testoInBase64(r.testo) });
        else if (r.tipo === 'file') aggiunte.push({ percorso: r.percorso, b64: this.b64Di(r.percorso) });
        else if (this.esisteSuGithubPrima(r.percorso)) eliminate.push(r.percorso);
      }
      const pagine = lotto.filter((r) => r.percorso.endsWith('.md')).length, file = lotto.length - pagine;
      const docenti = lotto.some((r) => r.ruolo !== 'studente'), studenti = lotto.some((r) => r.ruolo === 'studente');
      const titolo = `Catalogo: ${[pagine && `${pagine} ${pagine === 1 ? 'pagina' : 'pagine'}`, file && `${file} file`].filter(Boolean).join(', ')} (${[studenti && 'studenti', docenti && 'docenti'].filter(Boolean).join(' e ')})${saltaCostruzione || righe.length ? ' [skip ci]' : ''}`;
      const daInviare = aggiunte.length || eliminate.length;
      // l'ora PRIMA del commit: la costruzione su GitHub parte appena il commit esiste, spesso prima
      // che la risposta torni qui (il commit può metterci parecchi secondi)
      const prima = Date.now();
      if (daInviare) {
        if (!this.testa) this.testa = await gh.testa(this.env);
        try {
          commit = await gh.commit(this.env, { expected: this.testa, aggiunte, eliminate, titolo });
        } catch (e) {
          if (!e.superato) throw e;
          // il ramo è cambiato da fuori (es. un push dal Mac): ripartiamo dall'ultimo commit
          this.testa = await gh.testa(this.env);
          this.controllato = 0;
          commit = await gh.commit(this.env, { expected: this.testa, aggiunte, eliminate, titolo });
        }
        this.testa = commit;
      }
      // segniamo come inviate solo le righe non cambiate nel frattempo
      for (const r of lotto) this.sql.exec('UPDATE modifiche SET inviata = 1 WHERE percorso = ? AND versione = ?', r.percorso, r.versione);
      // per l'indicatore "Pubblicazione in corso": fino a quale salvataggio è arrivato su GitHub, e quando
      const invii = JSON.parse(this.kv('invii') ?? '[]');
      invii.push({ ora: daInviare ? prima : 0, commit: daInviare ? commit : null, fino: Math.max(...lotto.map((r) => r.quando)) }); // ora 0: niente da pubblicare
      this.kv('invii', JSON.stringify(invii.slice(-100)));
    }
    this.kv('ultimo_invio', String(Date.now()));
    const restano = this.sql.exec('SELECT COUNT(*) AS n FROM modifiche WHERE inviata = 0').one().n;
    if (restano) await this.ctx.storage.setAlarm(Date.now() + (Number(this.env.ATTESA_MS) || ATTESA));
    return commit;
  }

  // per le eliminazioni: il file c'era su GitHub prima di questo invio?
  esisteSuGithubPrima(percorso) {
    if (percorso.startsWith('public/media/')) return this.base?.media.has(percorso.slice(6)) ?? true;
    return percorso in (this.base?.file ?? {}) || !this.base;
  }

  // ultime costruzioni del sito su GitHub (la più recente per prima): le chiediamo al massimo ogni 10 secondi, anche se le chiedono in tanti
  async costruzioni() {
    if (this.ultimeCostruzioni && Date.now() - this.ultimeCostruzioni.letta < 10000) return this.ultimeCostruzioni.dati;
    let dati = this.ultimeCostruzioni?.dati ?? [];
    try { dati = await gh.ultimePubblicazioni(this.env); } catch { /* GitHub non risponde: teniamo l'ultimo stato */ }
    this.ultimeCostruzioni = { letta: Date.now(), dati };
    return dati;
  }
  async costruzione() { return (await this.costruzioni())[0] ?? null; }

  // le mie modifiche (salvate fino al momento "da") sono sul sito?
  //   attesa: ancora nella sala d'attesa · corso: su GitHub, sito in costruzione · fatto: sul sito · errore
  async pubblicato(da) {
    if (!da) return { stato: 'fatto' };
    const ferme = this.sql.exec('SELECT COUNT(*) AS n FROM modifiche WHERE inviata = 0 AND quando <= ?', da).one().n;
    if (ferme) return { stato: 'attesa', prossimoInvio: await this.ctx.storage.getAlarm() };
    const voce = JSON.parse(this.kv('invii') ?? '[]').find((x) => x.fino >= da);
    const invio = voce ? voce.ora : Number(this.kv('ultimo_invio') ?? 0);
    if (!invio) return { stato: 'fatto' };
    // contano la costruzione del mio commit e quelle partite dopo l'invio: ognuna costruisce tutto
    // il sito com'era in quel momento, quindi basta che una sia riuscita
    const dopo = (await this.costruzioni()).filter((c) => (voce?.commit && c.commit === voce.commit) || Date.parse(c.creata) >= invio - (voce?.commit ? 3000 : 90000)); // invii registrati dalla versione vecchia: margine largo
    const riuscita = dopo.find((c) => c.stato === 'completed' && c.esito === 'success');
    if (riuscita) return { stato: 'fatto', quando: riuscita.aggiornata };
    if (dopo.some((c) => c.stato !== 'completed')) return { stato: 'corso' };
    if (dopo.some((c) => c.stato === 'completed' && c.esito === 'failure')) return { stato: 'errore' };
    return { stato: 'corso' }; // la costruzione non è ancora partita

  }

  async stato() {
    const inAttesa = this.sql.exec('SELECT COUNT(*) AS n FROM modifiche WHERE inviata = 0').one().n;
    const prossimo = await this.ctx.storage.getAlarm();
    const pubblicazione = await this.costruzione();
    return { inAttesa, prossimoInvio: inAttesa ? prossimo : null, ultimoInvio: Number(this.kv('ultimo_invio') ?? 0) || null, pubblicazione, testa: this.testa };
  }

  // ---------------------------------------------------------------- richieste dal worker
  async fetch(req) {
    const url = new URL(req.url);
    const azione = url.pathname.slice(1);
    const q = Object.fromEntries(url.searchParams);
    let utente = {};
    try { utente = JSON.parse(decodeURIComponent(req.headers.get('X-Utente') ?? '{}')); } catch { /* niente */ }
    const email = String(utente.email ?? '').toLowerCase();
    try {
      // dal login: questo indirizzo può entrare? se no lascia una richiesta ai docenti
      if (azione === 'entra') {
        const ruolo = await this.ruoloDi(email);
        if (!ruolo) await this.accessi.richiedi({ email, nome: utente.nome });
        else {
          // ricorda l'ultimo accesso: nell'area docenti compare il pallino accanto a chi è già entrato
          const ingressi = JSON.parse(this.kv('ingressi') ?? '{}');
          ingressi[email] = Date.now();
          this.kv('ingressi', JSON.stringify(ingressi));
        }
        return json({ ruolo });
      }
      if (azione === 'file-in-attesa') return this.fileInAttesa(q.percorso ?? '');

      const ruolo = await this.ruoloDi(email);
      if (!ruolo) return errore('Il tuo indirizzo non è (più) tra quelli che possono entrare', 403);
      const docente = ruolo === 'editor' || ruolo === 'admin';
      const corpo = () => req.json();

      switch (azione) {
        case 'io': return json({ email, nome: utente.nome ?? '', ruolo, online: true });
        case 'archivio': return await this.archivio();
        case 'scrivi': return json(await this.scrivi(ruolo, await corpo()));
        case 'carica': return json(await this.carica(ruolo, q, await req.text()));
        case 'stato': if (!docente) return errore('Solo per docenti', 403); return json(await this.stato());
        case 'pubblicato': return json(await this.pubblicato(Number(q.da ?? 0)));
        case 'pubblica': {
          if (ruolo !== 'admin') return errore('Solo per admin', 403);
          await this.invia({ saltaCostruzione: true });
          await gh.avviaPubblicazione(this.env);
          this.ultimeCostruzioni = null;
          return json({ ok: true, avviata: Date.now() });
        }
      }
      if (azione.startsWith('accessi')) {
        if (ruolo !== 'admin') return errore('Solo per admin', 403);
        switch (azione) {
          case 'accessi': return json({ ...(await this.accessi.leggi()), ingressi: JSON.parse(this.kv('ingressi') ?? '{}') });
          case 'accessi-aggiungi': return json(await this.accessi.aggiungi(await corpo()));
          case 'accessi-modifica': await this.accessi.modifica(await corpo()); return json({ ok: true });
          case 'accessi-rimuovi': await this.accessi.rimuovi(await corpo()); return json({ ok: true });
        }
      }
      return errore('Non trovato', 404);
    } catch (e) {
      return errore(String(e?.message ?? e));
    }
  }
}
