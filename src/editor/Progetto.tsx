// Schermata di un progetto: struttura delle pagine (trascina per ordinare e annidare) e impostazioni
import { useEffect, useMemo, useRef, useState } from 'react';
import { chiedi, creaPagina, vai, carica, ONLINE } from './api';
import { Barra, Schermata, Aggiungi } from './Barra';
import Stile from './Stile';
import { t } from './lingua';

type Fase = { id: string; titolo: string; sotto: string; ordine: number; nascosta?: boolean };
type Dati = { progetto: { id: string; titolo: string; autori: string[]; anno: string; copertina?: string; anteprima?: string; nascosta?: boolean }; identita: Record<string, string>; fasi: Fase[]; anni: { id: string; titolo: string }[] };
type Cade = { id: string; dove: 'prima' | 'dopo' | 'dentro' };

// figli di una pagina, in ordine
const figli = (fasi: Fase[], madre: string) => fasi.filter((f) => (f.sotto || '') === madre).sort((a, b) => a.ordine - b.ordine || a.titolo.localeCompare(b.titolo));
const discendenti = (fasi: Fase[], id: string): Set<string> => {
  const out = new Set<string>([id]);
  let cambiato = true;
  while (cambiato) { cambiato = false; for (const f of fasi) if (out.has(f.sotto) && !out.has(f.id)) { out.add(f.id); cambiato = true; } }
  return out;
};

// sposta una pagina e rinumera i fratelli
function sposta(fasi: Fase[], id: string, cade: Cade): Fase[] {
  const io = fasi.find((f) => f.id === id)!;
  const bersaglio = cade.id === '' ? null : fasi.find((f) => f.id === cade.id)!;
  const nuovaMadre = cade.dove === 'dentro' ? (bersaglio?.id ?? '') : (bersaglio?.sotto ?? '');
  const lista = figli(fasi, nuovaMadre).filter((f) => f.id !== id);
  let i = cade.dove === 'dentro' ? lista.length : lista.findIndex((f) => f.id === cade.id) + (cade.dove === 'dopo' ? 1 : 0);
  if (i < 0) i = lista.length;
  lista.splice(i, 0, io);
  const nuovi = new Map(lista.map((f, n) => [f.id, { ...f, sotto: nuovaMadre, ordine: n + 1 }]));
  // rinumera anche la vecchia lista da cui la pagina è uscita
  const vecchia = figli(fasi, io.sotto || '').filter((f) => f.id !== id);
  vecchia.forEach((f, n) => { if (!nuovi.has(f.id)) nuovi.set(f.id, { ...f, ordine: n + 1 }); });
  return fasi.map((f) => nuovi.get(f.id) ?? f);
}

function Albero({ dati, setFasi }: { dati: Dati; setFasi: (f: Fase[]) => void }) {
  const fasi = dati.fasi;
  const [preso, setPreso] = useState<string | null>(null);
  const [cade, setCade] = useState<Cade | null>(null);
  const vietati = useMemo(() => (preso ? discendenti(fasi, preso) : new Set<string>()), [preso, fasi]);

  const sopra = (id: string, radice = false) => (e: React.DragEvent) => {
    if (!preso || vietati.has(id)) return;
    e.preventDefault(); e.stopPropagation();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    const dove: Cade['dove'] = radice ? 'dentro' : y < 0.3 ? 'prima' : y > 0.7 ? 'dopo' : 'dentro';
    if (cade?.id !== id || cade.dove !== dove) setCade({ id, dove });
  };
  const lascia = (e: React.DragEvent) => {
    e.preventDefault();
    if (preso && cade) setFasi(sposta(fasi, preso, cade));
    setPreso(null); setCade(null);
  };

  const elimina = async (f: Fase) => {
    const n = discendenti(fasi, f.id).size - 1;
    if (!confirm(`${n ? t('Eliminare la pagina "{p}" e le sue {n} sottopagine?', { p: f.titolo, n }) : t('Eliminare la pagina "{p}"?', { p: f.titolo })}\n${t('Non si può annullare da qui.')}`)) return;
    try { await chiedi('elimina', { c: 'fasi', id: f.id }); window.location.reload(); } catch (e: any) { alert(e.message); }
  };

  const riga = (f: Fase, livello: number): JSX.Element => (
    <li key={f.id}>
      <div className="voce" style={{ paddingLeft: 12 + livello * 28 }} draggable
        data-trascinato={preso === f.id || undefined}
        data-cade={cade?.id === f.id ? cade.dove : undefined}
        onDragStart={(e) => { setPreso(f.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.id); }}
        onDragEnd={() => { setPreso(null); setCade(null); }}
        onDragOver={sopra(f.id)} onDrop={lascia}>
        <span className="voce__maniglia" title={t('Trascina')} aria-hidden="true">⠿</span>
        <a className="voce__titolo" href={`/editor/?pagina=fasi/${f.id}`} draggable={false}>{f.titolo}</a>
        <span className="voce__azioni">
          <button type="button" className="bottoncino" title={t('Aggiungi una sottopagina')} aria-label={t('Aggiungi una sottopagina a {p}', { p: f.titolo })} onClick={() => {
            const titolo = prompt(t('Titolo della sottopagina di "{p}":', { p: f.titolo }));
            if (titolo?.trim()) creaPagina({ tipo: 'fase', progetto: dati.progetto.id, titolo, sotto: f.id }).catch((e) => alert(e.message));
          }}>+</button>
          <a className="bottone bottone--piccolo" href={`/editor/?pagina=fasi/${f.id}`}>{t('Modifica')}</a>
          <button type="button" className="bottoncino bottoncino--pericolo" title={t('Elimina')} aria-label={t('Elimina la pagina {p}', { p: f.titolo })} onClick={() => elimina(f)}>🗑</button>
        </span>
      </div>
      {figli(fasi, f.id).length > 0 && <ul>{figli(fasi, f.id).map((x) => riga(x, livello + 1))}</ul>}
    </li>
  );

  return (
    <ul className="albero">
      <li>
        <div className="voce voce--radice" data-cade={cade?.id === '' ? 'dentro' : undefined} onDragOver={sopra('', true)} onDrop={lascia}>
          <span className="voce__maniglia" aria-hidden="true">★</span>
          <a className="voce__titolo" href={`/editor/?pagina=progetti/${dati.progetto.id}`}>{dati.progetto.titolo} <span className="tenue">· {t('pagina principale')}</span></a>
          <span className="voce__azioni"><a className="bottone bottone--piccolo" href={`/editor/?pagina=progetti/${dati.progetto.id}`}>{t('Modifica')}</a></span>
        </div>
        <ul>{figli(fasi, '').map((f) => riga(f, 1))}</ul>
      </li>
    </ul>
  );
}

export default function Progetto({ id }: { id: string }) {
  const [dati, setDati] = useState<Dati | null>(null);
  const [errore, setErrore] = useState('');
  // impostazioni e stile si salvano insieme con "Salva" in alto; la struttura delle pagine si salva subito
  const [stato, setStato] = useState<'' | 'modificato' | 'salvataggio' | 'salvato'>('');
  const [struttura, setStruttura] = useState('');
  const [imp, setImpVero] = useState({ titolo: '', autori: '', anno: '', anteprima: '', nascosta: false });
  const [identita, setIdentitaVera] = useState<Record<string, string>>({ preset: 'catalogo' });
  const [cambiati, setCambiati] = useState({ imp: false, identita: false });
  const setImp = (v: typeof imp) => { setImpVero(v); setCambiati((c) => ({ ...c, imp: true })); setStato('modificato'); };
  const setIdentita = (v: Record<string, string>) => { setIdentitaVera(v); setCambiati((c) => ({ ...c, identita: true })); setStato('modificato'); };
  const statoRef = useRef(stato); statoRef.current = stato;
  useEffect(() => {
    const avvisa = (e: BeforeUnloadEvent) => { if (statoRef.current === 'modificato') { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', avvisa);
    return () => window.removeEventListener('beforeunload', avvisa);
  }, []);
  const [caricaAnteprima, setCaricaAnteprima] = useState('');
  const fileAnteprima = useRef<HTMLInputElement>(null);
  useEffect(() => {
    chiedi<Dati>('progetto', undefined, `?id=${encodeURIComponent(id)}`).then((d) => {
      setDati(d); setImpVero({ titolo: d.progetto.titolo, autori: d.progetto.autori.join(', '), anno: d.progetto.anno, anteprima: d.progetto.anteprima ?? '', nascosta: !!d.progetto.nascosta });
      setIdentitaVera({ preset: 'catalogo', ...(d.identita ?? {}) });
    }).catch((e) => setErrore(e.message));
  }, [id]);

  const cambiaStruttura = async (fasi: Fase[]) => {
    setDati({ ...dati!, fasi });
    setStruttura(t('Salvataggio…'));
    try {
      await chiedi('struttura', { progetto: id, voci: fasi.map((f) => ({ id: f.id, sotto: f.sotto, ordine: f.ordine })) });
      setStruttura(t('Ordine delle pagine salvato'));
    } catch (e: any) { setStruttura(''); alert(e.message); window.location.reload(); }
  };

  const salva = async () => {
    if (!imp.titolo.trim()) { alert(t('Il progetto ha bisogno di un nome.')); return; }
    setStato('salvataggio');
    try {
      if (cambiati.imp) {
        await chiedi('impostazioni', { progetto: id, ...imp });
        await chiedi('visibilita', { c: 'progetti', id, nascosta: imp.nascosta });
        setDati((d) => d && ({ ...d, progetto: { ...d.progetto, titolo: imp.titolo, anno: imp.anno } }));
      }
      if (cambiati.identita) await chiedi('identita', { progetto: id, identita });
      setCambiati({ imp: false, identita: false });
      setStato('salvato');
    } catch (e: any) { setStato('modificato'); alert(`${t('Non sono riuscito a salvare')}: ${e.message}`); }
  };
  const etichetta = { '': '', modificato: t('Modifiche non salvate'), salvataggio: t('Salvataggio…'), salvato: t('Salvato') }[stato];

  if (errore) return <><Barra titolo={t('Progetto')} indietro={{ href: '/editor/', testo: t('Area studenti') }} /><Schermata><p className="errore">{errore}</p></Schermata></>;
  if (!dati) return <><Barra titolo={t('Progetto')} indietro={{ href: '/editor/', testo: t('Area studenti') }} /><Schermata><p className="tenue">{t('Caricamento…')}</p></Schermata></>;

  return (
    <>
      <Barra titolo={dati.progetto.titolo} sotto={dati.anni.find((a) => a.id === dati.progetto.anno)?.titolo}
        indietro={{ href: '/editor/', testo: t('Area studenti') }}
        sito={`/progetti/${id}/`}
        azioni={
          <span className="editor-salva">
            <span className={`editor-stato editor-stato--${stato || 'vuoto'}`} role="status">{etichetta}</span>
            <button type="button" className="bottone bottone--pieno bottone-salva" disabled={stato === 'salvataggio'} onClick={salva}>
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 3h11l4 4v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a1 2 0 0 1 1-2z M8 3v5h7V3 M7 21v-7h10v7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>
              {t('Salva')}
            </button>
          </span>
        } />
      <Schermata>
        <div className="colonna-unica">
          <section className="riquadro">
            <h2>{t('Pagine del progetto')}</h2>
            <p className="tenue">{t('Trascina una pagina per cambiarne l\'ordine. Lasciala al centro di un\'altra per farla diventare una sua sottopagina.')}</p>
            <Albero dati={dati} setFasi={cambiaStruttura} />
            {struttura && <p className="tenue" role="status">{struttura}</p>}
            <Aggiungi etichetta={t('Nuova pagina')} campi={[{ nome: 'titolo', segnaposto: t('Titolo della pagina'), obbligatorio: true }]}
              invia={(v) => creaPagina({ tipo: 'fase', progetto: id, titolo: v.titolo })} />
          </section>

          <section className="riquadro">
            <h2>{t('Impostazioni')}</h2>
            <form className="campi campi--impostazioni" onSubmit={(e) => { e.preventDefault(); salva(); }}>
              <label>{t('Nome del progetto')}<input value={imp.titolo} onChange={(e) => setImp({ ...imp, titolo: e.target.value })} required /></label>
              <label>{t('Autori')} <span className="tenue">({t('separati da virgola')})</span><textarea rows={3} value={imp.autori} onChange={(e) => setImp({ ...imp, autori: e.target.value })} /></label>
              <label>{t('Corso e anno')}<select value={imp.anno} onChange={(e) => setImp({ ...imp, anno: e.target.value })}>
                {dati.anni.map((a) => <option key={a.id} value={a.id}>{a.titolo}</option>)}
              </select></label>
              <div className="anteprima">
                <span>{t('Immagine di anteprima')} <span className="tenue">({t('800 × 700, nelle schede del corso')})</span></span>
                <div className="anteprima__img" style={imp.anteprima || dati.progetto.copertina ? { backgroundImage: `url("${imp.anteprima || dati.progetto.copertina}")` } : undefined}>
                  {!imp.anteprima && <span style={{ background: 'rgba(255,255,255,.85)', padding: '4px 8px', borderRadius: 4 }}>{dati.progetto.copertina ? t('Ora si usa la copertina') : t('Nessuna immagine')}</span>}
                </div>
                <div className="modulo__azioni">
                  <button type="button" className="bottone" onClick={() => fileAnteprima.current?.click()}>{caricaAnteprima || (imp.anteprima ? t('Sostituisci') : t('Carica immagine'))}</button>
                  {imp.anteprima && <button type="button" className="bottone" onClick={() => setImp({ ...imp, anteprima: '' })}>{t('Togli')}</button>}
                </div>
                <span className="tenue" style={{ fontSize: 12 }}>{ONLINE ? t('Viene ritagliata da sola a 800 × 700, tenendo il centro.') : t('Viene ritagliata da sola a 800 × 700 tenendo la parte più interessante.')}</span>
                <input ref={fileAnteprima} type="file" accept="image/*" hidden onChange={async (e) => {
                  const f = e.target.files?.[0]; if (!f) return;
                  setCaricaAnteprima(t('Caricamento…'));
                  try {
                    const j = await carica(f, id, 'anteprima');
                    setImp({ ...imp, anteprima: j.percorso });
                  } catch (x: any) { alert(x.message); } finally { setCaricaAnteprima(''); e.target.value = ''; }
                }} />
              </div>
              <label className="interruttore"><input type="checkbox" checked={!imp.nascosta} onChange={(e) => setImp({ ...imp, nascosta: !e.target.checked })} /> {t('Mostra il progetto nel menu laterale')}</label>
            </form>
            <p className="tenue">{t('La copertina si cambia nella pagina principale; font e colori qui sotto, in Stile del progetto.')} <a href={`/editor/?pagina=progetti/${id}`}>{t('Apri la pagina principale')}</a></p>
            <hr />
            <button type="button" className="bottone bottone--pericolo" onClick={async () => {
              const nome = prompt(`${t('Per eliminare il progetto e tutte le sue {n} pagine, scrivi il suo nome:', { n: dati.fasi.length + 1 })}\n${dati.progetto.titolo}`);
              if (nome === null) return;
              if (nome.trim() !== dati.progetto.titolo.trim()) { alert(t('Il nome non corrisponde: progetto non eliminato.')); return; }
              try { await chiedi('elimina', { c: 'progetti', id }); vai(''); } catch (e: any) { alert(e.message); }
            }}>{t('Elimina il progetto')}</button>
          </section>
        </div>
        <div id="stile"><Stile progetto={id} valore={identita} cambia={setIdentita} /></div>
      </Schermata>
    </>
  );
}
