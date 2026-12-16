// Prima schermata: corsi, anni e progetti (l'ordine dei progetti si cambia nell'area docenti)
import { useEffect, useState } from 'react';
import { chiedi, vai, chiEntra, type Io } from './api';
import { Barra, Schermata, Aggiungi } from './Barra';
import { t } from './lingua';

type Prog = { id: string; titolo: string; copertina?: string; autori: string[]; pagine: number };
type Anno = { id: string; titolo: string; progetti: Prog[] };
type Corso = { id: string; titolo: string; anni: Anno[] };

function Progetti({ anno }: { anno: Anno }) {
  return (
    <div className="schede">
      {anno.progetti.map((p) => (
        <a key={p.id} className="scheda" href={`/editor/?progetto=${p.id}`}>
          <div className="scheda__immagine">{p.copertina ? <img src={p.copertina} alt="" loading="lazy" /> : <span aria-hidden="true">{p.titolo.slice(0, 1)}</span>}</div>
          <div className="scheda__testo">
            <strong>{p.titolo}</strong>
            <span>{p.autori.length ? p.autori.join(', ') : t('Autori da aggiungere')}</span>
            <span className="tenue">{p.pagine === 1 ? t('1 pagina oltre alla principale') : t('{n} pagine oltre alla principale', { n: p.pagine })}</span>
          </div>
        </a>
      ))}
      <div className="scheda scheda--nuova">
        <Aggiungi etichetta={t('Nuovo progetto')}
          campi={[{ nome: 'titolo', segnaposto: t('Nome del progetto'), obbligatorio: true }, { nome: 'autori', segnaposto: t('Autori, separati da virgola') }]}
          invia={async (v) => {
            // crea il progetto (con la sua pagina principale) e apre subito impostazioni e stile
            const j = await chiedi<{ col: string; id: string }>('nuova', { tipo: 'progetto', anno: anno.id, titolo: v.titolo, autori: v.autori });
            vai(`?progetto=${j.id}`);
          }} />
      </div>
    </div>
  );
}

export default function Catalogo() {
  const [corsi, setCorsi] = useState<Corso[] | null>(null);
  const [errore, setErrore] = useState('');
  const [io, setIo] = useState<Io | null>(null);
  useEffect(() => {
    chiedi<{ corsi: Corso[] }>('catalogo').then((d) => setCorsi(d.corsi)).catch((e) => setErrore(e.message));
    chiEntra().then(setIo);
  }, []);
  const docente = io && io.ruolo !== 'studente';
  return (
    <>
      <Barra titolo={t('Area studenti')} sotto={t('Progetti degli studenti')}
        azioni={docente ? <a className="bottone" href="/editor/?area=docenti">{t('Area docenti')}</a> : undefined} />
      <Schermata>
        {errore && <p className="errore">{errore}</p>}
        {!corsi && !errore && <p className="tenue">{t('Caricamento…')}</p>}
        {corsi?.map((c) => (
          <section key={c.id} className="corso">
            <h1>{c.titolo}</h1>
            {c.anni.length === 0 && <p className="tenue">{t('Nessun anno ancora: lo aggiunge un docente dall\'Area docenti.')}</p>}
            {c.anni.map((a) => (
              <div key={a.id} className="anno">
                <h2>{a.titolo}</h2>
                <Progetti anno={a} />
              </div>
            ))}
          </section>
        ))}
      </Schermata>
    </>
  );
}
