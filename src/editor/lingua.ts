// Lingua dell'interfaccia del CMS (italiano / inglese). I testi si scrivono in italiano dentro t('…'):
// in inglese si usa la traduzione qui sotto; se manca, resta l'italiano.
import { EN } from './lingua-en';

export type Lingua = 'it' | 'en';
const salvata = (() => { try { return localStorage.getItem('cms-lingua'); } catch { return null; } })();
export const lingua: Lingua = salvata === 'en' ? 'en' : 'it';

export function t(testo: string, valori?: Record<string, string | number>) {
  let r = lingua === 'en' ? (EN[testo] ?? testo) : testo;
  if (valori) for (const [k, v] of Object.entries(valori)) r = r.split(`{${k}}`).join(String(v));
  return r;
}

export function cambiaLingua(l: Lingua) {
  try { localStorage.setItem('cms-lingua', l); } catch { /* niente */ }
  window.location.reload();
}
