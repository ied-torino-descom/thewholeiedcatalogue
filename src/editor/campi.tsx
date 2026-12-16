// Campi su misura per l'editor: colore, immagine (libreria + caricamento), punto focale, cursori.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createUsePuck, FieldLabel } from '@puckeditor/core';
import { t } from './lingua';
import { carica as caricaFile, elencoMedia } from './api';
import { Campioni } from './tavolozza';

const usePuck = createUsePuck();

// progetto della pagina aperta: serve per la libreria immagini
export const contesto: { progetto: string; pagine: { titolo: string; url: string }[] } = { progetto: '', pagine: [] };

type Props<T> = { value: T; onChange: (v: T) => void; field: any; name: string; readOnly?: boolean };

const Etichetta = ({ testo, children }: { testo?: string; children: any }) => (
  <FieldLabel label={testo ?? ''} el="div"><div className="campo">{children}</div></FieldLabel>
);

// ---------------- colore
// contrasto WCAG tra due colori esadecimali (4,5:1 è il minimo per i testi normali)
export function contrasto(a: string, b: string) {
  const lum = (h: string) => {
    const m = h.replace('#', '').match(/.{2}/g);
    if (!m || m.length < 3) return 1;
    const [r, g, bb] = m.map((x) => { const c = parseInt(x, 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bb;
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
// link di un pulsante: un indirizzo esterno, oppure un'altra pagina del progetto (o del sito, fuori dai progetti)
function CampoLink({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const v = value || '';
  const interna = contesto.pagine.find((p) => p.url === v);
  const [modo, setModo] = useState<'esterno' | 'pagina'>(interna || (v.startsWith('/') && !v.startsWith('//')) ? 'pagina' : 'esterno');
  return (
    <Etichetta testo={label}>
      <div className="link-modo" role="radiogroup" aria-label={label}>
        {([['esterno', t('Link esterno')], ['pagina', t('Altra pagina')]] as const).map(([m, nome]) => (
          <label key={m} className="link-modo__voce">
            <input type="radio" name={`modo-${label}`} checked={modo === m} onChange={() => {
              // passando ad "Altra pagina" propone subito la prima pagina dell'elenco (così il campo resta in quella modalità)
              setModo(m); onChange(m === 'pagina' ? (contesto.pagine[0]?.url ?? '') : '');
            }} />{nome}
          </label>
        ))}
      </div>
      {modo === 'esterno' ? (
        <input className="campo-link" type="url" inputMode="url" value={v} placeholder="https://…" aria-label={t('Indirizzo')}
          onChange={(e) => onChange(e.target.value.trim())} />
      ) : (
        <select className="campo-link" value={interna ? v : ''} aria-label={t('Pagina')} onChange={(e) => onChange(e.target.value)}>
          <option value="">{t('Scegli una pagina…')}</option>
          {contesto.pagine.map((p) => <option key={p.url} value={p.url}>{p.titolo}</option>)}
        </select>
      )}
    </Etichetta>
  );
}

export function campoLink(label: string) {
  return { type: 'custom' as const, label, render: ({ value, onChange }: Props<string>) => <CampoLink label={label} value={value} onChange={onChange} /> };
}

export function campoColore(label: string, testo = false) {
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<string>) => {
      const v = value || '';
      const valido = /^#[0-9a-f]{6}$/i.test(v);
      return (
        <Etichetta testo={label}>
          <div className="colore">
            <label className={`colore__campione${v ? '' : ' colore__campione--vuoto'}`} style={{ background: valido ? v : undefined }} title={t('Scegli un colore')}>
              <input type="color" value={valido ? v : '#000000'} onChange={(e) => onChange(e.target.value)} />
            </label>
            <input className="colore__testo" value={v} placeholder={t('predefinito')} aria-label={label} onChange={(e) => onChange(e.target.value.trim())} />
            {v && <button type="button" className="bottoncino" onClick={() => onChange('')} title={t('Torna al predefinito')} aria-label={t('Torna al predefinito')}>×</button>}
          </div>
          <Campioni valore={v} scegli={onChange} />
          {testo && valido && contrasto(v, '#ffffff') < 4.5 && (
            <div className="campo__avviso">{t('Su sfondo bianco si legge poco (contrasto {r}:1, servono almeno 4,5). Va bene per titoli grandi o su sfondi scuri.', { r: contrasto(v, '#ffffff').toFixed(1) })}</div>
          )}
        </Etichetta>
      );
    },
  };
}

// ---------------- cursore numerico
export function campoCursore(label: string, min: number, max: number, unita = '', passo = 1) {
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<number>) => {
      const v = Number.isFinite(value) ? value : min;
      return (
        <Etichetta testo={label}>
          <div className="cursore">
            <input type="range" min={min} max={max} step={passo} value={v} onChange={(e) => onChange(Number(e.target.value))} />
            <span className="cursore__valore">{v}{unita}</span>
          </div>
        </Etichetta>
      );
    },
  };
}

// ---------------- larghezza della colonna: 12 tacche cliccabili
export function campoLarghezza(label: string, min: number, max: number) {
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<number>) => (
      <Etichetta testo={`${label}: ${value ?? min}/12`}>
        <div className="tacche">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((i) => (
            <button type="button" key={i} disabled={i < min || i > max}
              className={`tacca${i <= (value ?? 0) ? ' tacca--piena' : ''}`}
              onClick={() => onChange(i === value && min === 0 ? 0 : i)} title={String(i)} />
          ))}
          {min === 0 && <button type="button" className="bottoncino" onClick={() => onChange(0)}>0</button>}
        </div>
      </Etichetta>
    ),
  };
}

// ---------------- proporzione del riquadro
const PROPORZIONI = () => [['', t('Originale')], ['1/1', t('Quadrato 1:1')], ['4/3', '4:3'], ['3/2', '3:2'], ['16/9', '16:9'], ['21/9', t('Panoramica 21:9')], ['3/4', t('Verticale 3:4')], ['2/3', t('Verticale 2:3')], ['9/16', t('Verticale 9:16')]];
// ---------------- formato delle immagini: Originale / Small, Medium, Large × orizzontale, verticale, quadrato
// si salva come "dimensione" (larghezza in %) + "proporzione" (ritaglio): vedi formatoImmagine() in config.tsx
export const FORMATI_DIM: Record<string, string> = { s: '33', m: '50', l: '100' };
export const FORMATI_PROP: Record<string, string> = { o: '4/3', v: '3/4', q: '1/1' };
export function formatoDa(dimensione?: string, proporzione?: string): string {
  const d = dimensione || '100', p = proporzione || '';
  if (!p && d === '100') return 'originale';
  const kd = Object.keys(FORMATI_DIM).find((k) => FORMATI_DIM[k] === d);
  const kp = Object.keys(FORMATI_PROP).find((k) => FORMATI_PROP[k] === p);
  return kd && kp ? `${kd}-${kp}` : '';
}
export function campoFormato(label: string) {
  const gruppi: [string, string][] = [['s', 'Small'], ['m', 'Medium'], ['l', 'Large']];
  const forme: [string, string][] = [['o', t('orizzontale')], ['v', t('verticale')], ['q', t('quadrato')]];
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<string>) => {
      const v = value || '';
      return (
        <Etichetta testo={label}>
          <select className="selezione" value={v} aria-label={label} onChange={(e) => onChange(e.target.value)}>
            {!v && <option value="">{t('Come importata')}</option>}
            <option value="originale">{t('Originale')}</option>
            {gruppi.map(([k, nome]) => (
              <optgroup key={k} label={nome}>
                {forme.map(([f, fn]) => <option key={f} value={`${k}-${f}`}>{nome} · {fn}</option>)}
              </optgroup>
            ))}
          </select>
        </Etichetta>
      );
    },
  };
}

export function campoProporzione(label: string) {
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<string>) => {
      const v = value || '';
      const nota = PROPORZIONI().some(([k]) => k === v);
      return (
        <Etichetta testo={label}>
          <select className="selezione" value={v} aria-label={label} onChange={(e) => onChange(e.target.value)}>
            {!nota && <option value={v}>{t('Ritaglio originale')} ({v.replace('/', ':')})</option>}
            {PROPORZIONI().map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
          </select>
        </Etichetta>
      );
    },
  };
}

// ---------------- punto focale del ritaglio (clic sull'immagine)
export function campoPunto(label: string) {
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<string>) => {
      const immagine = usePuck((s) => (s.selectedItem?.props as any)?.immagine);
      const [x, y] = (value || '50% 50%').split(/\s+/).map((s) => parseFloat(s));
      if (!immagine) return <></>;
      return (
        <Etichetta testo={label}>
          <div className="punto" onClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const px = Math.round(((e.clientX - r.left) / r.width) * 100);
            const py = Math.round(((e.clientY - r.top) / r.height) * 100);
            onChange(`${px}% ${py}%`);
          }}>
            <img src={immagine} alt="" />
            <span className="punto__segno" style={{ left: `${x}%`, top: `${y}%` }} />
          </div>
          <div className="campo__nota">{t('Clicca sul punto da tenere al centro del ritaglio.')}</div>
        </Etichetta>
      );
    },
  };
}

// ---------------- immagine: anteprima, libreria del progetto, caricamento
async function carica(file: File): Promise<string> {
  return (await caricaFile(file, contesto.progetto)).percorso;
}

function Libreria({ onScegli, onChiudi }: { onScegli: (p: string) => void; onChiudi: () => void }) {
  const [elenco, setElenco] = useState<{ percorso: string }[] | null>(null);
  const [stato, setStato] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  useEffect(() => {
    elencoMedia(contesto.progetto).then(setElenco).catch(() => setElenco([]));
  }, []);
  const conFile = async (files: FileList | null) => {
    if (!files?.length) return;
    setStato(t('Caricamento…'));
    try { onScegli(await carica(files[0])); } catch (e: any) { setStato(`${t('Errore')}: ${e.message}`); }
  };
  return createPortal(
    <div className="libreria" onClick={onChiudi}>
      <div className="libreria__finestra" onClick={(e) => e.stopPropagation()}
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); conFile(e.dataTransfer.files); }}>
        <div className="libreria__testa">
          <strong>{t('Immagini del progetto')}</strong>
          <button type="button" className="bottone bottone--pieno" onClick={() => inp.current?.click()}>{t('Carica dal computer')}</button>
          <input ref={inp} type="file" accept="image/*" hidden onChange={(e) => conFile(e.target.files)} />
          <span className="libreria__stato">{stato || t('oppure trascina qui un file')}</span>
          <button type="button" className="bottoncino" onClick={onChiudi} title={t('Chiudi')} aria-label={t('Chiudi')}>×</button>
        </div>
        <div className="libreria__griglia">
          {elenco === null && <p>{t('Caricamento…')}</p>}
          {elenco?.length === 0 && <p>{t('Nessuna immagine ancora.')}</p>}
          {elenco?.map((m) => (
            <button type="button" key={m.percorso} onClick={() => onScegli(m.percorso)}><img src={m.percorso} alt="" loading="lazy" /></button>
          ))}
        </div>
      </div>
    </div>,
    document.querySelector('.cms') ?? document.body,
  );
}

export function campoImmagine(label: string) {
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<string>) => {
      const [aperta, setAperta] = useState(false);
      return (
        <Etichetta testo={label}>
          <div className="immagine-campo">
            {value
              ? <button type="button" className="immagine-campo__anteprima" onClick={() => setAperta(true)} title={t('Cambia immagine')}><img src={value} alt={t('Immagine scelta')} /></button>
              : <button type="button" className="immagine-campo__vuota" onClick={() => setAperta(true)}>+ {t('Scegli o carica un\'immagine')}</button>}
            {value && (
              <div className="immagine-campo__azioni">
                <button type="button" className="bottone" onClick={() => setAperta(true)}>{t('Cambia')}</button>
                <button type="button" className="bottone" onClick={() => onChange('')}>{t('Togli')}</button>
              </div>
            )}
          </div>
          {aperta && <Libreria onChiudi={() => setAperta(false)} onScegli={(p) => { onChange(p); setAperta(false); }} />}
        </Etichetta>
      );
    },
  };
}

// ---------------- materiale scaricabile: un file qualsiasi fino a 20 MB
const pesoLeggibile = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export function campoAllegato(label: string) {
  return {
    type: 'custom' as const, label,
    render: ({ value, onChange }: Props<{ file: string; peso: number }>) => {
      const inp = useRef<HTMLInputElement>(null);
      const [stato, setStato] = useState('');
      const v = value ?? { file: '', peso: 0 };
      const invia = async (f?: File) => {
        if (!f) return;
        if (f.size > 20 * 1048576) { setStato(t('Il file pesa {p}: il massimo è 20 MB', { p: pesoLeggibile(f.size) })); return; }
        setStato(t('Caricamento…'));
        try {
          const j = await caricaFile(f, contesto.progetto, 'file');
          onChange({ file: j.percorso, peso: j.peso }); setStato('');
        } catch (e: any) { setStato(`${t('Errore')}: ${e.message}`); }
      };
      return (
        <Etichetta testo={label}>
          <div className="allegato" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); invia(e.dataTransfer.files[0]); }}>
            {v.file
              ? <div className="allegato__file"><strong>{v.file.split('/').pop()}</strong><span>{v.peso ? pesoLeggibile(v.peso) : ''}</span></div>
              : <div className="allegato__vuoto">{t('PDF, presentazioni, archivi ZIP… fino a 20 MB. Puoi anche trascinarlo qui.')}</div>}
            <div className="immagine-campo__azioni">
              <button type="button" className="bottone" onClick={() => inp.current?.click()}>{v.file ? t('Sostituisci') : t('Carica un file')}</button>
              {v.file && <button type="button" className="bottone" onClick={() => onChange({ file: '', peso: 0 })}>{t('Togli')}</button>}
            </div>
            {stato && <div className="campo__nota">{stato}</div>}
            <input ref={inp} type="file" hidden onChange={(e) => { invia(e.target.files?.[0]); e.target.value = ''; }} />
          </div>
        </Etichetta>
      );
    },
  };
}
