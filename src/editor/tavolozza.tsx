// Colori pronti da scegliere con un clic in tutti i selettori di colore dell'editor.
//   pagine dei progetti: i colori dell'identità del progetto (punto di partenza + modifiche)
//   altre pagine: i colori del tema IED
import { useSyncExternalStore } from 'react';
import { PRESET } from '../lib/identita';
import { t } from './lingua';

export type Campione = { colore: string; nome: string };

export const TEMA_IED = (): Campione[] => [
  { colore: '#e30613', nome: t('Rosso IED') },
  { colore: '#000000', nome: t('Nero') },
  { colore: '#141414', nome: t('Quasi nero') },
  { colore: '#ffffff', nome: t('Bianco') },
  { colore: '#ffccff', nome: t('Rosa IED') },
  { colore: '#ffff96', nome: t('Giallo IED') },
  { colore: '#e2e1e1', nome: t('Grigio IED') },
];

// colori dell'identità di un progetto (quelli scelti, altrimenti quelli del punto di partenza)
export function coloriIdentita(id: any = {}): Campione[] {
  const p: any = PRESET[id?.preset ?? 'catalogo'] ?? PRESET.catalogo;
  const v = (k: string) => (/^#[0-9a-f]{3,8}$/i.test(id?.[k] ?? '') ? id[k] : p[k]);
  const voci: [string, string][] = [
    [v('accento'), t('Accento')], [v('tenue'), t('Tenue')], [v('testo'), t('Testo')],
    [v('sfondo'), t('Sfondo')], [v('testo_su_accento'), t('Testo sopra l\'accento')],
  ];
  const visti = new Set<string>();
  return voci.filter(([c]) => c && !visti.has(c.toLowerCase()) && visti.add(c.toLowerCase())).map(([colore, nome]) => ({ colore, nome }));
}

// tavolozza attuale (la imposta l'editor quando apre una pagina, e la aggiorna se cambia l'identità)
let attuale: Campione[] = TEMA_IED();
const ascolta = new Set<() => void>();
export function impostaTavolozza(c: Campione[]) {
  if (JSON.stringify(c) === JSON.stringify(attuale)) return;
  attuale = c; ascolta.forEach((f) => f());
}
export const useTavolozza = () => useSyncExternalStore((f) => { ascolta.add(f); return () => ascolta.delete(f); }, () => attuale);

// pallini colorati: un clic sceglie il colore
export function Campioni({ valore, scegli, campioni }: { valore?: string; scegli: (c: string) => void; campioni?: Campione[] }) {
  const tav = useTavolozza();
  const lista = campioni ?? tav;
  if (!lista.length) return null;
  return (
    <div className="campioni" role="group" aria-label={t('Colori pronti')}>
      {lista.map((c) => (
        <button key={c.colore + c.nome} type="button" className="campioni__pallino"
          aria-pressed={(valore ?? '').toLowerCase() === c.colore.toLowerCase()}
          title={`${c.nome} · ${c.colore}`} aria-label={`${c.nome} ${c.colore}`}
          style={{ background: c.colore }}
          onMouseDown={(e) => e.preventDefault() /* nel menu del testo non si perde la selezione */}
          onClick={(e) => { e.preventDefault(); scegli(c.colore); }} />
      ))}
    </div>
  );
}
