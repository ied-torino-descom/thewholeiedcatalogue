// Area docenti: corsi, anni, ordine dei progetti, pagine del sito e (solo admin) accessi
import { useEffect, useState, useRef } from 'react';
import { chiedi, vai, chiEntra, ONLINE, type Io } from './api';
import { Barra, Schermata, Aggiungi, NomeModificabile } from './Barra';
import { useRiordina } from './trascina';
import { t, lingua } from './lingua';

type Prog = { id: string; titolo: string; nascosta?: boolean };
type Anno = { id: string; titolo: string; abstract?: string; docenti?: string[]; progetti: Prog[] };
type Corso = { id: string; titolo: string; anni: Anno[] };
type Fase = { id: string; titolo: string; sotto: string; ordine: number; nascosta?: boolean };
type DoveAnno = { id: string; titolo: string };

// pagine di un progetto, aperte a richiesta
function PagineProgetto({ id }: { id: string }) {
  const [fasi, setFasi] = useState<Fase[] | null>(null);
  useEffect(() => { chiedi<{ fasi: Fase[] }>('progetto', undefined, `?id=${encodeURIComponent(id)}`).then((d) => setFasi(d.fasi)).catch(() => setFasi([])); }, [id]);
  if (!fasi) return <p className="tenue sotto-elenco">{t('Caricamento…')}</p>;
  const figli = (m: string) => fasi.filter((f) => (f.sotto || '') === m).sort((a, b) => a.ordine - b.ordine);
  const ramo = (m: string, livello: number): JSX.Element[] => figli(m).flatMap((f) => [
    <li key={f.id} style={{ paddingLeft: livello * 18 }} className={f.nascosta ? 'voce--nascosta' : ''}>
      <a href={`/editor/?pagina=fasi/${f.id}`}>{f.titolo}</a>
    </li>,
    ...ramo(f.id, livello + 1),
  ]);
  return (
    <ul className="sotto-elenco">
      <li><a href={`/editor/?pagina=progetti/${id}`}>★ {t('Pagina principale')}</a></li>
      {ramo('', 0)}
      {fasi.length === 0 && <li className="tenue">{t('Nessuna altra pagina')}</li>}
    </ul>
  );
}

// finestra di conferma per le azioni che non si annullano (eliminare un progetto)
function Conferma({ aperta, titolo, children, conferma, annulla, testoConferma, attesa }: {
  aperta: boolean; titolo: string; children: React.ReactNode; conferma: () => void; annulla: () => void; testoConferma: string; attesa?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (aperta && !d.open) d.showModal(); if (!aperta && d.open) d.close(); }, [aperta]);
  return (
    <dialog ref={ref} className="conferma" aria-labelledby="conferma-titolo" onCancel={(e) => { e.preventDefault(); if (!attesa) annulla(); }}>
      <h2 id="conferma-titolo">{titolo}</h2>
      <div className="conferma__testo">{children}</div>
      <div className="conferma__azioni">
        <button type="button" className="bottone" autoFocus onClick={annulla} disabled={attesa}>{t('Annulla')}</button>
        <button type="button" className="bottone bottone--pericolo" onClick={conferma} disabled={attesa}>{attesa ? t('Eliminazione…') : testoConferma}</button>
      </div>
    </dialog>
  );
}

function Progetti({ anno, anni, ricarica }: { anno: Anno; anni: DoveAnno[]; ricarica: () => void }) {
  const [lista, setLista] = useState(anno.progetti);
  const [aperti, setAperti] = useState<Set<string>>(new Set());
  const [daEliminare, setDaEliminare] = useState<Prog | null>(null);
  const [eliminando, setEliminando] = useState(false);
  useEffect(() => setLista(anno.progetti), [anno]);
  const trascina = useRiordina(lista.map((p) => p.id), async (ids) => {
    setLista(ids.map((id) => lista.find((p) => p.id === id)!));
    try { await chiedi('progetti-ordine', { ids }); } catch (e: any) { alert(e.message); ricarica(); }
  });
  if (!lista.length) return <p className="tenue sotto-elenco">{t('Nessun progetto in questo anno')}</p>;
  return (
    <>
    <Conferma aperta={!!daEliminare} titolo={t('Eliminare il progetto?')} testoConferma={t('Elimina il progetto')} attesa={eliminando}
      annulla={() => setDaEliminare(null)}
      conferma={async () => {
        if (!daEliminare) return;
        setEliminando(true);
        try { await chiedi('elimina', { c: 'progetti', id: daEliminare.id }); setDaEliminare(null); ricarica(); }
        catch (x: any) { alert(x.message); }
        finally { setEliminando(false); }
      }}>
      <p>{t('Il progetto «{p}» e tutte le sue pagine spariranno dal catalogo e dal sito.', { p: daEliminare?.titolo ?? '' })}</p>
      <p className="tenue">{t('Dall\'editor non si può annullare. Resta però nella cronologia di GitHub, da dove si può recuperare se serve.')}</p>
    </Conferma>
    <ul className="elenco-progetti">
      {lista.map((p) => (
        <li key={p.id} {...trascina(p.id)}>
          <div className="voce voce--progetto">
            <span className="voce__maniglia" title={t('Trascina per cambiare l\'ordine')} aria-hidden="true">⠿</span>
            <button type="button" className="apri-chiudi" aria-expanded={aperti.has(p.id)} aria-label={t('Pagine di {p}', { p: p.titolo })}
              onClick={() => { const n = new Set(aperti); n.has(p.id) ? n.delete(p.id) : n.add(p.id); setAperti(n); }} />
            <a className="voce__titolo" href={`/editor/?progetto=${p.id}`} draggable={false}>{p.titolo}</a>
            <span className="voce__azioni">
              <select className="sposta" aria-label={t('Sposta {p} in un altro corso o anno', { p: p.titolo })} value=""
                onChange={async (e) => {
                  const dove = e.target.value; if (!dove) return;
                  const nome = anni.find((a) => a.id === dove)?.titolo;
                  if (!confirm(t('Spostare "{p}" in {dove}?', { p: p.titolo, dove: nome ?? dove }))) return;
                  try { await chiedi('sposta-progetto', { progetto: p.id, anno: dove }); ricarica(); } catch (x: any) { alert(x.message); }
                }}>
                <option value="">{t('Sposta in…')}</option>
                {anni.filter((a) => a.id !== anno.id).map((a) => <option key={a.id} value={a.id}>{a.titolo}</option>)}
              </select>
              <button type="button" className="bottoncino bottoncino--pericolo" title={t('Elimina il progetto')} aria-label={t('Elimina il progetto {p}', { p: p.titolo })}
                onClick={() => setDaEliminare(p)}>🗑</button>
            </span>
          </div>
          {aperti.has(p.id) && <PagineProgetto id={p.id} />}
        </li>
      ))}
    </ul>
    </>
  );
}

// abstract dell'anno (sintesi del brief) e docenti: compaiono sotto l'anno nella pagina del corso.
// Campi sempre visibili a tutta larghezza; Salva e Annulla compaiono quando li cambi.
function CampoCrescente(props: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const campo = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const c = campo.current; if (c) { c.style.height = 'auto'; c.style.height = `${c.scrollHeight + 2}px`; } }, [props.value]);
  return <textarea ref={campo} rows={1} {...props} />;
}

function Abstract({ anno, apri, ricarica }: { anno: Anno; apri: (si: boolean) => void; ricarica: () => void }) {
  const salvato = anno.abstract ?? '';
  const salvatiDocenti = (anno.docenti ?? []).join('\n');
  const [testo, setTesto] = useState(salvato);
  const [docenti, setDocenti] = useState(salvatiDocenti);
  const [salvo, setSalvo] = useState(false);
  useEffect(() => setTesto(salvato), [salvato]);
  useEffect(() => setDocenti(salvatiDocenti), [salvatiDocenti]);
  const pulisci = (x: string) => x.split('\n').map((r) => r.trim()).filter(Boolean).join('\n');
  const cambiato = testo.trim() !== salvato.trim() || pulisci(docenti) !== pulisci(salvatiDocenti);
  return (
    <form className="abstract-anno" onSubmit={async (e) => {
      e.preventDefault(); setSalvo(true);
      try { await chiedi('abstract', { id: anno.id, testo, docenti: pulisci(docenti).split('\n').filter(Boolean) }); ricarica(); }
      catch (x: any) { alert(x.message); } finally { setSalvo(false); }
    }}>
      <CampoCrescente maxLength={1500} value={testo}
        aria-label={t('Abstract di {a}', { a: anno.titolo })}
        placeholder={t('Abstract dell\'anno: scrivi qui una sintesi del brief. Compare grande sotto l\'anno, nella pagina del corso.')}
        onFocus={() => apri(true)} onBlur={() => apri(false)}
        onChange={(e) => setTesto(e.target.value)} />
      <CampoCrescente value={docenti} className="abstract-anno__docenti"
        aria-label={t('Docenti di {a}', { a: anno.titolo })}
        placeholder={t('Docenti: un nome per riga (compaiono sotto l\'abstract)')}
        onFocus={() => apri(true)} onBlur={() => apri(false)}
        onChange={(e) => setDocenti(e.target.value)} />
      {cambiato && (
        <div className="abstract-anno__piede">
          <span className="tenue">{t('{n} / 1500 caratteri · una riga vuota per andare a capo con un nuovo paragrafo', { n: testo.length })}</span>
          <span className="modulo__azioni">
            <button type="button" className="bottone" onClick={() => { setTesto(salvato); setDocenti(salvatiDocenti); }}>{t('Annulla')}</button>
            <button type="submit" className="bottone bottone--pieno" disabled={salvo}>{salvo ? t('Salvataggio…') : t('Salva')}</button>
          </span>
        </div>
      )}
    </form>
  );
}

function Anni({ corso, anni, ricarica }: { corso: Corso; anni: DoveAnno[]; ricarica: () => void }) {
  const [scrivendo, setScrivendo] = useState<string | null>(null); // mentre si scrive l'abstract l'anno non si trascina
  const trascina = useRiordina(corso.anni.map((a) => a.id), async (ids) => {
    try { await chiedi('riordina', { c: 'catalogo', ids }); } catch (e: any) { alert(e.message); }
    ricarica();
  });
  return (
    <div className="anni">
      {corso.anni.map((a) => (
        <div key={a.id} className="anno-blocco" {...trascina(a.id)} draggable={scrivendo !== a.id}>
          <div className="voce voce--anno">
            <span className="voce__maniglia" title={t('Trascina')} aria-hidden="true">⠿</span>
            <NomeModificabile valore={a.titolo} salva={async (v) => { await chiedi('rinomina', { c: 'catalogo', id: a.id, titolo: v }); ricarica(); }} />
            <span className="tenue">{a.progetti.length === 1 ? t('1 progetto') : t('{n} progetti', { n: a.progetti.length })}</span>
            <span className="voce__azioni">
              <button type="button" className="bottoncino bottoncino--pericolo" title={t('Elimina l\'anno')} aria-label={t('Elimina l\'anno {a}', { a: a.titolo })} onClick={async () => {
                if (!confirm(t('Eliminare l\'anno {a} di {c}?', { a: a.titolo, c: corso.titolo }))) return;
                try { await chiedi('elimina', { c: 'catalogo', id: a.id }); ricarica(); } catch (e: any) { alert(e.message); }
              }}>🗑</button>
            </span>
          </div>
          <Abstract anno={a} apri={(si) => setScrivendo(si ? a.id : null)} ricarica={ricarica} />
          <Progetti anno={a} anni={anni} ricarica={ricarica} />
        </div>
      ))}
    </div>
  );
}

type Pagina = { id: string; titolo: string; nascosta?: boolean };

function PagineSito({ pagine, ricarica }: { pagine: Pagina[]; ricarica: () => void }) {
  const [lista, setLista] = useState(pagine);
  useEffect(() => setLista(pagine), [pagine]);
  const trascina = useRiordina(lista.map((p) => p.id), async (ids) => {
    setLista(ids.map((id) => lista.find((p) => p.id === id)!));
    // le pagine libere stanno nel menu dopo i corsi
    try { await chiedi('riordina', { c: 'catalogo', ids, da: 101 }); } catch (e: any) { alert(e.message); ricarica(); }
  });
  return (
    <div className="riquadro">
      <h2>{t('Pagine del sito')}</h2>
      <p className="tenue">{t('Trascina le pagine per cambiarne l\'ordine nel menu del sito, dove compaiono sotto il titolo "Risorse". L\'elenco dei corsi in home e quello dei progetti nelle pagine dei corsi si aggiornano da soli.')}</p>
      <ul className="elenco-semplice">
        <li className="voce">
          <span className="voce__maniglia" aria-hidden="true">★</span>
          <a className="voce__titolo" href="/editor/?pagina=catalogo/home-page">Home</a>
          <span className="voce__azioni"><a className="bottone bottone--piccolo" href="/editor/?pagina=catalogo/home-page">{t('Modifica')}</a></span>
        </li>
        {lista.map((p) => (
          <li key={p.id} className={`voce${p.nascosta ? ' voce--nascosta' : ''}`} {...trascina(p.id)}>
            <span className="voce__maniglia" title={t('Trascina')} aria-hidden="true">⠿</span>
            <a className="voce__titolo" href={`/editor/?pagina=catalogo/${p.id}`} draggable={false}>{p.titolo}</a>
            <span className="voce__azioni">
              <button type="button" className="bottoncino" aria-pressed={!!p.nascosta}
                title={p.nascosta ? t('Nascosta nel menu laterale: clic per mostrarla') : t('Visibile nel menu laterale: clic per nasconderla')}
                aria-label={p.nascosta ? t('Mostra "{p}" nel menu', { p: p.titolo }) : t('Nascondi "{p}" dal menu', { p: p.titolo })}
                onClick={async () => {
                  setLista(lista.map((x) => (x.id === p.id ? { ...x, nascosta: !p.nascosta } : x)));
                  try { await chiedi('visibilita', { c: 'catalogo', id: p.id, nascosta: !p.nascosta }); } catch (e: any) { alert(e.message); ricarica(); }
                }}>{p.nascosta ? '⊘' : '👁'}</button>
              <a className="bottone bottone--piccolo" href={`/editor/?pagina=catalogo/${p.id}`}>{t('Modifica')}</a>
              <button type="button" className="bottoncino bottoncino--pericolo" title={t('Elimina la pagina')} aria-label={t('Elimina la pagina {p}', { p: p.titolo })} onClick={async () => {
                if (!confirm(t('Eliminare la pagina "{p}"?', { p: p.titolo }))) return;
                try { await chiedi('elimina', { c: 'catalogo', id: p.id }); ricarica(); } catch (e: any) { alert(e.message); }
              }}>🗑</button>
            </span>
          </li>
        ))}
      </ul>
      <Aggiungi etichetta={t('Nuova pagina (es. Chi siamo)')} campi={[{ nome: 'titolo', segnaposto: t('Titolo della pagina'), obbligatorio: true }]}
        invia={async (v) => { const j = await chiedi<{ col: string; id: string }>('nuova-pagina-libera', v); vai(`?pagina=${j.col}/${j.id}`); }} />
    </div>
  );
}

// ---------------- accessi: solo admin
type Utente = { email: string; ruolo: 'studente' | 'editor' | 'admin'; anno?: string; aggiunto?: string };
type Richiesta = { email: string; nome?: string; data?: string };

function Accessi({ anni }: { anni: DoveAnno[] }) {
  const [dati, setDati] = useState<{ utenti: Utente[]; richieste: Richiesta[]; ingressi?: Record<string, number> } | null>(null);
  const [testo, setTesto] = useState('');
  const [tipo, setTipo] = useState<'studente' | 'docente'>('studente');
  const [anno, setAnno] = useState(anni[0]?.id ?? '');
  const [ruolo, setRuolo] = useState<'editor' | 'admin'>('editor');
  const [esito, setEsito] = useState<any>(null);
  const carica = () => chiedi('accessi').then(setDati).catch((e) => alert(e.message));
  useEffect(() => { carica(); }, []);
  useEffect(() => { if (!anno && anni[0]) setAnno(anni[0].id); }, [anni]);
  if (!dati) return <div className="riquadro"><h2>{t('Accessi')}</h2><p className="tenue">{t('Caricamento…')}</p></div>;

  const docenti = dati.utenti.filter((u) => u.ruolo !== 'studente').sort((a, b) => a.email.localeCompare(b.email));
  const studenti = dati.utenti.filter((u) => u.ruolo === 'studente');
  const gruppi = [...anni.map((a) => ({ id: a.id, titolo: a.titolo })), { id: '', titolo: t('Senza anno') }]
    .map((g) => ({ ...g, persone: studenti.filter((s) => (s.anno ?? '') === g.id || (g.id === '' && !anni.some((a) => a.id === s.anno))).sort((a, b) => a.email.localeCompare(b.email)) }))
    .filter((g) => g.persone.length);
  // pallino verde con la spunta per chi ha già fatto il login (online; in locale non c'è il dato)
  const Entrato = ({ email }: { email: string }) => {
    const quando = dati.ingressi?.[email.toLowerCase()];
    return quando
      ? <span className="entrato entrato--si" title={t('Ultimo accesso: {d}', { d: ora(quando) })} aria-label={t('Ultimo accesso: {d}', { d: ora(quando) })}>✓</span>
      : <span className="entrato" title={t('Non ha ancora fatto l\'accesso')} aria-label={t('Non ha ancora fatto l\'accesso')} />;
  };
  const togli = async (u: Utente) => {
    if (!confirm(t('Togliere l\'accesso a {e}?', { e: u.email }))) return;
    try { await chiedi('accessi-rimuovi', { email: u.email }); carica(); } catch (e: any) { alert(e.message); }
  };

  return (
    <div className="riquadro accessi">
      <h2>{t('Accessi')} <span className="etichetta-admin">admin</span></h2>
      <p className="tenue">{t('Entrano solo gli indirizzi in elenco. Gli studenti modificano i progetti; i docenti editor anche corsi, anni e pagine del sito; gli admin anche gli accessi.')}</p>

      <div className="accessi__griglia">
      <div>
      <h3>{t('Aggiungi accessi')}</h3>
      <form className="campi accessi__modulo" onSubmit={async (e) => {
        e.preventDefault();
        try { const r = await chiedi('accessi-aggiungi', { testo, tipo, anno: tipo === 'studente' ? anno : undefined, ruolo }); setEsito(r); if (r.aggiunti.length || r.aggiornati.length) setTesto(''); carica(); }
        catch (x: any) { alert(x.message); }
      }}>
        <label>{t('Indirizzi email')}
          <textarea rows={3} value={testo} onChange={(e) => setTesto(e.target.value)} placeholder={t('Incolla uno o più indirizzi, separati da spazio, virgola o tab')} required />
        </label>
        <div className="scelta-tipo" role="radiogroup" aria-label={t('Tipo di accesso')}>
          <label className="interruttore"><input type="radio" name="tipo" checked={tipo === 'studente'} onChange={() => setTipo('studente')} /> {t('Studenti')}</label>
          <label className="interruttore"><input type="radio" name="tipo" checked={tipo === 'docente'} onChange={() => setTipo('docente')} /> {t('Docenti')}</label>
        </div>
        {tipo === 'studente'
          ? <label>{t('Corso e anno')}<select value={anno} onChange={(e) => setAnno(e.target.value)}>{anni.map((a) => <option key={a.id} value={a.id}>{a.titolo}</option>)}</select></label>
          : <label>{t('Ruolo')}<select value={ruolo} onChange={(e) => setRuolo(e.target.value as any)}><option value="editor">{t('Editor (progetti, corsi e pagine)')}</option><option value="admin">{t('Admin (anche gli accessi)')}</option></select></label>}
        <button type="submit" className="bottone bottone--pieno">{t('Aggiungi')}</button>
        {esito && (
          <div className="esito" role="status">
            {esito.aggiunti.length > 0 && <p>{t('Aggiunti: {n}', { n: esito.aggiunti.length })}</p>}
            {esito.aggiornati.length > 0 && <p>{t('Già presenti, aggiornati: {n}', { n: esito.aggiornati.length })}</p>}
            {esito.scartati.length > 0 && <p className="errore">{t('Non aggiunti:')} {esito.scartati.map((s: any) => `${s.email} (${t(s.motivo)})`).join(', ')}</p>}
          </div>
        )}
      </form>

      {dati.richieste.length > 0 && (
        <>
          <h3>{t('Richieste in attesa')} <span className="conteggio">{dati.richieste.length}</span></h3>
          <ul className="persone">
            {dati.richieste.map((r) => (
              <li key={r.email}><span>{r.email}</span><button type="button" className="bottone bottone--piccolo" onClick={() => setTesto((x) => `${x} ${r.email}`.trim())}>{t('Metti nel modulo')}</button></li>
            ))}
          </ul>
        </>
      )}

      </div>
      <div>
      <h3>{t('Docenti')} <span className="conteggio">{docenti.length}</span></h3>
      {docenti.length === 0 && <p className="tenue">{t('Nessun docente in elenco.')}</p>}
      <ul className="persone">
        {docenti.map((u) => (
          <li key={u.email}>
            <span className="persona"><Entrato email={u.email} />{u.email}</span>
            <select value={u.ruolo} aria-label={t('Ruolo di {e}', { e: u.email })} onChange={async (e) => {
              try { await chiedi('accessi-modifica', { email: u.email, ruolo: e.target.value }); carica(); } catch (x: any) { alert(x.message); }
            }}><option value="editor">Editor</option><option value="admin">Admin</option></select>
            <button type="button" className="bottoncino bottoncino--pericolo" aria-label={t('Togli {e}', { e: u.email })} title={t('Togli l\'accesso')} onClick={() => togli(u)}>🗑</button>
          </li>
        ))}
      </ul>

      <h3>{t('Studenti')} <span className="conteggio">{studenti.length}</span></h3>
      {studenti.length === 0 && <p className="tenue">{t('Nessuno studente in elenco.')}</p>}
      {gruppi.map((g) => (
        <details key={g.id || 'senza'} className="gruppo">
          <summary>{g.titolo} <span className="conteggio">{g.persone.length}</span>{dati.ingressi && <span className="tenue gruppo__entrati">{t('{n} già entrati', { n: g.persone.filter((p) => dati.ingressi?.[p.email.toLowerCase()]).length })}</span>}</summary>
          <ul className="persone">
            {g.persone.map((u) => (
              <li key={u.email}>
                <span className="persona"><Entrato email={u.email} />{u.email}</span>
                <button type="button" className="bottoncino bottoncino--pericolo" aria-label={t('Togli {e}', { e: u.email })} title={t('Togli l\'accesso')} onClick={() => togli(u)}>🗑</button>
              </li>
            ))}
          </ul>
        </details>
      ))}
      </div>
      </div>
    </div>
  );
}

// online: stato della pubblicazione del sito e (solo admin) "Pubblica ora"
type StatoPubblicazione = {
  inAttesa: number; prossimoInvio: number | null; ultimoInvio: number | null;
  pubblicazione: { stato: string; esito: string | null; iniziata: string; aggiornata: string; indirizzo: string } | null;
};
const ora = (d: string | number) => new Date(d).toLocaleString(lingua === 'en' ? 'en-GB' : 'it-IT', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });

function Pubblicazione({ admin }: { admin: boolean }) {
  const [s, setS] = useState<StatoPubblicazione | null>(null);
  const [avviata, setAvviata] = useState(0);
  const [errore, setErrore] = useState('');
  const aggiorna = () => chiedi<StatoPubblicazione>('stato').then((x) => { setS(x); setErrore(''); }).catch((e) => setErrore(e.message));
  const p = s?.pubblicazione;
  const inCorso = !!p && p.stato !== 'completed';
  // mentre si pubblica controlliamo ogni 5 secondi, altrimenti ogni 30
  useEffect(() => { aggiorna(); }, []);
  useEffect(() => {
    const attesa = inCorso || (avviata && Date.now() - avviata < 60000) ? 5000 : 30000;
    const x = setTimeout(aggiorna, attesa);
    return () => clearTimeout(x);
  }, [s, avviata]);
  let testo = t('Controllo lo stato…'), classe = '';
  if (p && inCorso) { testo = t('Pubblicazione in corso (iniziata alle {o}): il sito sarà aggiornato tra un paio di minuti', { o: ora(p.iniziata) }); classe = 'pubblica--corso'; }
  else if (avviata && Date.now() - avviata < 60000) { testo = t('Pubblicazione avviata, sta per partire…'); classe = 'pubblica--corso'; }
  else if (p?.esito === 'success') { testo = t('Sito aggiornato alle {o}', { o: ora(p.aggiornata) }); classe = 'pubblica--ok'; }
  else if (p && p.esito !== 'cancelled') { testo = t('L\'ultima pubblicazione non è riuscita ({o})', { o: ora(p.aggiornata) }); classe = 'pubblica--errore'; }
  else if (p) { testo = t('Sito aggiornato'); classe = 'pubblica--ok'; }
  return (
    <div className="riquadro pubblica">
      <h2>{t('Pubblicazione')}</h2>
      <p className={`pubblica__stato ${classe}`} role="status">{testo}{classe === 'pubblica--errore' && p && <> · <a href={p.indirizzo} target="_blank" rel="noopener">{t('dettagli')}</a></>}</p>
      {s && <p className="tenue">{s.inAttesa
        ? t('{n} modifiche in attesa: vanno sul sito da sole entro pochi minuti.', { n: s.inAttesa })
        : t('Nessuna modifica in attesa.')}</p>}
      {admin && <button type="button" className="bottone bottone--pieno" disabled={inCorso && !!p && p.stato === 'queued'} onClick={async () => {
        try { await chiedi('pubblica', {}); setAvviata(Date.now()); aggiorna(); } catch (e: any) { alert(e.message); }
      }}>{t('Pubblica ora')}</button>}
      {admin && <p className="tenue">{t('Manda subito sul sito tutte le modifiche, senza aspettare. Serve per le correzioni dell\'ultimo minuto: in circa un minuto il sito è aggiornato.')}</p>}
      {errore && <p className="errore">{errore}</p>}
    </div>
  );
}

// schede dell'area docenti (nell'indirizzo: ?area=docenti&scheda=pagine)
type Scheda = 'corsi' | 'pagine' | 'utenti';
const schedaIniziale = (): Scheda => {
  const s = new URLSearchParams(window.location.search).get('scheda');
  return s === 'pagine' || s === 'utenti' ? s : 'corsi';
};

export default function Docenti() {
  const [corsi, setCorsi] = useState<Corso[] | null>(null);
  const [pagine, setPagine] = useState<Pagina[]>([]);
  const [errore, setErrore] = useState('');
  const [io, setIo] = useState<Io | null>(null);
  const [scheda, setScheda] = useState<Scheda>(schedaIniziale);
  const carica = () => chiedi<{ corsi: Corso[]; pagine: Pagina[] }>('catalogo').then((d) => { setCorsi(d.corsi); setPagine(d.pagine); }).catch((e) => setErrore(e.message));
  useEffect(() => { carica(); chiEntra().then(setIo); }, []);
  const trascina = useRiordina((corsi ?? []).map((c) => c.id), async (ids) => {
    setCorsi(ids.map((id) => corsi!.find((c) => c.id === id)!));
    try { await chiedi('riordina', { c: 'catalogo', ids }); } catch (e: any) { alert(e.message); carica(); }
  });
  const anni: DoveAnno[] = (corsi ?? []).flatMap((c) => c.anni.map((a) => ({ id: a.id, titolo: `${c.titolo} · ${a.titolo}` })));
  const admin = io?.ruolo === 'admin';
  const schede: { id: Scheda; nome: string }[] = [
    { id: 'corsi', nome: t('Corsi') },
    { id: 'pagine', nome: t('Pagine') },
    ...(admin ? [{ id: 'utenti' as Scheda, nome: t('Utenti') }] : []),
  ];
  const attiva = schede.some((x) => x.id === scheda) ? scheda : 'corsi';
  const vaiA = (s: Scheda) => {
    setScheda(s);
    const u = new URL(window.location.href); u.searchParams.set('scheda', s); window.history.replaceState(null, '', u);
  };
  const tastiera = (e: React.KeyboardEvent) => {
    const i = schede.findIndex((x) => x.id === attiva);
    const j = e.key === 'ArrowRight' ? (i + 1) % schede.length : e.key === 'ArrowLeft' ? (i - 1 + schede.length) % schede.length : -1;
    if (j < 0) return;
    e.preventDefault(); vaiA(schede[j].id);
    (document.getElementById(`scheda-${schede[j].id}`) as HTMLElement | null)?.focus();
  };

  if (io && io.ruolo === 'studente') return <><Barra titolo={t('Area docenti')} indietro={{ href: '/editor/', testo: t('Area studenti') }} /><Schermata><p>{t('Quest\'area è riservata ai docenti.')}</p></Schermata></>;

  return (
    <>
      <Barra titolo={t('Area docenti')} sotto={t('Corsi, pagine e utenti')} indietro={{ href: '/editor/', testo: t('Area studenti') }} />
      <Schermata>
        {errore && <p className="errore">{errore}</p>}
        <div className="linguette" role="tablist" aria-label={t('Sezioni dell\'area docenti')} onKeyDown={tastiera}>
          {schede.map((x) => (
            <button key={x.id} id={`scheda-${x.id}`} type="button" role="tab" className="linguette__voce"
              aria-selected={attiva === x.id} aria-controls={`pannello-${x.id}`} tabIndex={attiva === x.id ? 0 : -1}
              onClick={() => vaiA(x.id)}>{x.nome}</button>
          ))}
        </div>
        <div className={ONLINE ? 'due-colonne due-colonne--larga' : ''}>
          <section id={`pannello-${attiva}`} role="tabpanel" aria-labelledby={`scheda-${attiva}`} className="pannello">
            {attiva === 'corsi' && (
              <>
                <p className="tenue">{t('Trascina corsi, anni e progetti per cambiarne l\'ordine sul sito. Clic sul nome di un corso o di un anno per rinominarlo; sulla freccia di un progetto per vederne le pagine.')}</p>
                {corsi?.map((c) => (
                  <div key={c.id} className="riquadro corso-riquadro" {...trascina(c.id)}>
                    <div className="corso-riquadro__testa">
                      <span className="voce__maniglia" title={t('Trascina')} aria-hidden="true">⠿</span>
                      <NomeModificabile classe="nome--grande" valore={c.titolo} salva={async (v) => { await chiedi('rinomina', { c: 'catalogo', id: c.id, titolo: v }); carica(); }} />
                      <span className="voce__azioni">
                        <a className="bottone bottone--piccolo" href={`/editor/?pagina=catalogo/${c.id}`}>{t('Copertina e testo')}</a>
                        <button type="button" className="bottoncino bottoncino--pericolo" title={t('Elimina il corso')} aria-label={t('Elimina il corso {c}', { c: c.titolo })} onClick={async () => {
                          if (!confirm(t('Eliminare il corso {c}?', { c: c.titolo }))) return;
                          try { await chiedi('elimina', { c: 'catalogo', id: c.id }); carica(); } catch (e: any) { alert(e.message); }
                        }}>🗑</button>
                      </span>
                    </div>
                    <Anni corso={c} anni={anni} ricarica={carica} />
                    <Aggiungi etichetta={t('Nuovo anno accademico')} campi={[{ nome: 'titolo', segnaposto: t('Per esempio 2026/27'), obbligatorio: true }]}
                      invia={async (v) => { await chiedi('nuovo-anno', { corso: c.id, titolo: v.titolo }); carica(); }} />
                  </div>
                ))}
                <div className="riquadro riquadro--tratteggiato">
                  <Aggiungi etichetta={t('Nuovo corso')}
                    campi={[{ nome: 'titolo', segnaposto: t('Nome del corso'), obbligatorio: true }, { nome: 'anno', segnaposto: t('Primo anno accademico, per esempio 2026/27') }]}
                    invia={async (v) => { await chiedi('nuovo-corso', v); carica(); }} />
                </div>
              </>
            )}
            {attiva === 'pagine' && <PagineSito pagine={pagine} ricarica={carica} />}
            {attiva === 'utenti' && admin && corsi && <Accessi anni={anni} />}
          </section>
          {ONLINE && io && <aside><Pubblicazione admin={admin} /></aside>}
        </div>
      </Schermata>
    </>
  );
}
