// Indicatore "Pubblicazione in corso" (solo online).
// Dopo ogni salvataggio il servizio dà un "biglietto" (l'ora del salvataggio): l'indicatore gira
// finché le modifiche salvate fino a quel momento non sono sul sito pubblico, poi diventa una spunta verde.
// Riguarda le MIE modifiche: non resta acceso per quelle degli altri.
import { useEffect, useState } from 'react';
import { t } from './lingua';
import { ONLINE, chiedi } from './api';
import { CHIAVE_BIGLIETTO as CHIAVE, EVENTO_SALVATO as EVENTO, leggiBiglietto as leggi } from './online';

type Stato = 'attesa' | 'corso' | 'fatto' | 'errore';

export function StatoPubblicazione() {
  const [stato, setStato] = useState<Stato | null>(null);
  const [giro, setGiro] = useState(0);

  useEffect(() => {
    const ancora = () => setGiro((g) => g + 1);
    window.addEventListener(EVENTO, ancora);
    window.addEventListener('storage', ancora); // salvataggi da un'altra scheda
    return () => { window.removeEventListener(EVENTO, ancora); window.removeEventListener('storage', ancora); };
  }, []);

  useEffect(() => {
    if (!ONLINE) return;
    const da = leggi();
    if (!da) return;
    let fermo = false, timer = 0;
    const controlla = async () => {
      try {
        const r = await chiedi<{ stato: Stato }>('pubblicato', undefined, `?da=${da}`);
        if (fermo) return;
        setStato(r.stato);
        if (r.stato === 'fatto' || r.stato === 'errore') {
          // finito: il biglietto non serve più (se nel frattempo non ne è arrivato uno nuovo)
          if (leggi() === da) try { localStorage.removeItem(CHIAVE); } catch { /* niente */ }
          return;
        }
      } catch { /* rete: riproviamo */ }
      if (!fermo) timer = window.setTimeout(controlla, 8000);
    };
    setStato((s) => (s === 'fatto' || s === null ? 'attesa' : s));
    controlla();
    return () => { fermo = true; clearTimeout(timer); };
  }, [giro]);

  if (!ONLINE || !stato) return null;
  if (stato === 'fatto') return <span className="pubblicazione pubblicazione--fatto" role="status"><Spunta />{t('Pubblicato sul sito')}</span>;
  if (stato === 'errore') return <span className="pubblicazione pubblicazione--errore" role="status">{t('Pubblicazione non riuscita: avvisa un docente')}</span>;
  return (
    <span className="pubblicazione pubblicazione--corso" role="status" title={t('Le modifiche salvate arrivano sul sito pubblico in qualche minuto. Puoi continuare a lavorare.')}>
      <span className="pubblicazione__giro" aria-hidden="true" />{t('Pubblicazione in corso')}
    </span>
  );
}

const Spunta = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="8" fill="#1a8f3c" /><path d="M4.5 8.2l2.3 2.3 4.7-4.8" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
