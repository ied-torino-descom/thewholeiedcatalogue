// Barra in alto e pezzi comuni delle schermate del CMS (stesso aspetto della barra di Puck)
import { useEffect, useState, type ReactNode } from 'react';
import { t, lingua, cambiaLingua } from './lingua';
import { ONLINE, chiEntra, type Io } from './api';
import { StatoPubblicazione } from './Pubblicazione';

// online: chi è entrato e il pulsante per uscire
export function Uscita() {
  const [io, setIo] = useState<Io | null>(null);
  useEffect(() => { if (ONLINE) chiEntra().then(setIo); }, []);
  if (!ONLINE || !io?.email) return null;
  return <a className="barra__esci" href="/auth/logout" title={io.email}>{t('Esci')}</a>;
}

// selettore ITA / EN, uguale in tutte le schermate e nell'editor
export function SceltaLingua() {
  return (
    <div className="lingua" role="group" aria-label="Lingua / Language">
      <button type="button" aria-pressed={lingua === 'it'} onClick={() => lingua !== 'it' && cambiaLingua('it')}>ITA</button>
      <button type="button" aria-pressed={lingua === 'en'} onClick={() => lingua !== 'en' && cambiaLingua('en')}>EN</button>
    </div>
  );
}

// sito: dove porta "Vedi il sito" (sempre visibile): il sito intero o la pagina che si sta modificando
export function Barra({ indietro, titolo, sotto, azioni, sito = '/' }: { indietro?: { href: string; testo: string }; titolo: string; sotto?: string; azioni?: ReactNode; sito?: string }) {
  return (
    <header className="barra">
      <div className="barra__sinistra">
        <a href="/editor/" className="barra__marchio" title={t('Area studenti')}><img src="/logo/ied-logo-nero.png" alt="IED" /></a>
        {indietro && <a className="barra__indietro" href={indietro.href}>← {indietro.testo}</a>}
      </div>
      <div className="barra__titolo"><strong>{titolo}</strong>{sotto && <span>{sotto}</span>}</div>
      <div className="barra__azioni"><StatoPubblicazione />{azioni}<a className="bottone" href={sito} target="_blank" rel="noopener">{t('Vedi il sito')} ↗</a><SceltaLingua /><Uscita /></div>
    </header>
  );
}

export const Schermata = ({ children }: { children: ReactNode }) => <div className="schermata">{children}</div>;

// pulsante "+ qualcosa" che si apre in un piccolo modulo
export function Aggiungi({ etichetta, campi, invia, classe = '' }: {
  etichetta: string; classe?: string;
  campi: { nome: string; segnaposto: string; obbligatorio?: boolean }[];
  invia: (v: Record<string, string>) => Promise<void>;
}) {
  const [aperto, setAperto] = useState(false);
  const [v, setV] = useState<Record<string, string>>({});
  const [errore, setErrore] = useState('');
  const [attesa, setAttesa] = useState(false);
  if (!aperto) return <button type="button" className={`aggiungi ${classe}`} onClick={() => setAperto(true)}>+ {etichetta}</button>;
  return (
    <form className={`modulo ${classe}`} onSubmit={async (e) => {
      e.preventDefault(); setAttesa(true); setErrore('');
      try { await invia(v); setAperto(false); setV({}); } catch (x: any) { setErrore(x.message); } finally { setAttesa(false); }
    }}>
      {campi.map((c, i) => (
        <input key={c.nome} autoFocus={i === 0} required={c.obbligatorio} placeholder={c.segnaposto} aria-label={c.segnaposto}
          value={v[c.nome] ?? ''} onChange={(e) => setV({ ...v, [c.nome]: e.target.value })} />
      ))}
      <div className="modulo__azioni">
        <button type="submit" className="bottone bottone--pieno" disabled={attesa}>{attesa ? t('Un attimo…') : t('Crea')}</button>
        <button type="button" className="bottone" onClick={() => { setAperto(false); setErrore(''); }}>{t('Annulla')}</button>
      </div>
      {errore && <p className="errore">{errore}</p>}
    </form>
  );
}

// titolo che si modifica con un clic
export function NomeModificabile({ valore, salva, classe = '' }: { valore: string; salva: (v: string) => Promise<void>; classe?: string }) {
  const [modifica, setModifica] = useState(false);
  const [v, setV] = useState(valore);
  if (!modifica) return <button type="button" className={`nome ${classe}`} title={t('Clic per rinominare')} onClick={() => { setV(valore); setModifica(true); }}>{valore}</button>;
  return (
    <form className="nome-modulo" onSubmit={async (e) => { e.preventDefault(); try { await salva(v); setModifica(false); } catch (x: any) { alert(x.message); } }}>
      <input autoFocus value={v} aria-label={t('Nuovo nome')} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setModifica(false)} />
      <button type="submit" className="bottone bottone--pieno">OK</button>
    </form>
  );
}
