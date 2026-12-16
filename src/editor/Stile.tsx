// "Stile del progetto": font e colori validi per tutte le pagine del progetto, con anteprima dal vivo
import { useMemo, useRef, useState } from 'react';
import dati from '../lib/identita-dati.json';
import { cssIdentita } from '../lib/identita';
import { chiedi, carica } from './api';
import { contrasto } from './campi';
import { t } from './lingua';
import { Campioni, coloriIdentita, TEMA_IED, type Campione } from './tavolozza';

const PRESET = dati.preset as Record<string, Record<string, string>>;
const FONT = Object.keys(dati.font);
const COLORI = (): [string, string][] => [['accento', t('Accento')], ['tenue', t('Tenue')], ['sfondo', t('Sfondo pagina')], ['testo', t('Testo')], ['testo_su_accento', t('Testo sull\'accento')]];
export type Identita = Record<string, string>;

const ANTEPRIMA = (css: string) => `<!doctype html><html><head>
<link rel="stylesheet" href="/editor-tela/font.css"><link rel="stylesheet" href="/editor-tela/sito.css">
<style>body{margin:0;background:#fff}${css}</style></head><body>
<div class="progetto">
  <header class="eroe"><div class="eroe__testo"><span class="eroe__progetto">${t('Progetto')}</span><h1>${t('Titolo della pagina')}</h1><p class="eroe__sotto">${t('Un sottotitolo di esempio')}</p></div></header>
  <section class="blocco blocco--riga"><div class="blocco__interno"><div class="riga">
    <div class="colonna" style="grid-column:span 7">
      <div class="el-testo el-testo--titolo">${t('Titolo di sezione')}</div>
      <div class="el-testo"><p>${t('Un paragrafo di testo per vedere il font e i colori, con')} <strong>${t('grassetto')}</strong> ${t('e un')} <a href="#">link</a>.</p></div>
      <p class="el-pulsante"><a href="#">${t('Pulsante')}</a></p>
    </div>
    <div class="colonna" style="grid-column:span 5"><div class="el-testo el-testo--grande">${t('Testo grande')}</div><div class="el-testo el-testo--piccolo"><p>${t('Didascalia o nota piccola.')}</p></div></div>
  </div></div></section>
  <section class="blocco fascia fascia--accento"><div class="blocco__interno"><div class="testo"><h2>${t('Fascia accento')}</h2><p>${t('Testo sopra il colore accento.')}</p></div></div></section>
  <section class="blocco fascia fascia--tenue"><div class="blocco__interno"><div class="testo"><h2>${t('Fascia tenue')}</h2><p>${t('Testo sopra il colore tenue.')}</p></div></div></section>
</div></body></html>`;

function Colore({ etichetta, valore, base, cambia, campioni }: { etichetta: string; valore?: string; base: string; cambia: (v: string) => void; campioni: Campione[] }) {
  const v = valore || '';
  return (
    <div className="stile-colore__gruppo">
    <label className="stile-colore" title={v ? '' : `${t('Dal punto di partenza')}: ${base}`}>
      <span className="stile-colore__campione" style={{ background: v || base }}>
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(v || base) ? (v || base) : '#000000'} onChange={(e) => cambia(e.target.value)} />
      </span>
      <span>{etichetta}</span>
      {v && <button type="button" className="bottoncino" title={t('Torna al punto di partenza')} aria-label={t('Torna al punto di partenza')} onClick={(e) => { e.preventDefault(); cambia(''); }}>×</button>}
    </label>
    <Campioni valore={v || base} scegli={cambia} campioni={campioni} />
    </div>
  );
}

function FontFile({ etichetta, valore, progetto, cambia }: { etichetta: string; valore?: string; progetto: string; cambia: (v: string) => void }) {
  const inp = useRef<HTMLInputElement>(null);
  const [attesa, setAttesa] = useState(false);
  return (
    <div className="stile-font">
      <span className="tenue">{valore ? `${etichetta}: ${valore.split('/').pop()}` : t('Oppure carica un font tuo ({x})', { x: etichetta.toLowerCase() })}</span>
      <button type="button" className="bottone bottone--piccolo" disabled={attesa} onClick={() => inp.current?.click()}>{attesa ? t('Caricamento…') : valore ? t('Cambia') : t('Carica .woff2')}</button>
      {valore && <button type="button" className="bottoncino" title={t('Togli il font caricato')} aria-label={t('Togli il font caricato')} onClick={() => cambia('')}>×</button>}
      <input ref={inp} type="file" accept=".woff2,.woff,.ttf,.otf" hidden onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        setAttesa(true);
        try {
          cambia((await carica(f, progetto)).percorso);
        } catch (x: any) { alert(x.message); } finally { setAttesa(false); e.target.value = ''; }
      }} />
    </div>
  );
}

export default function Stile({ progetto, iniziale, docente = true }: { progetto: string; iniziale: Identita; docente?: boolean }) {
  const [id, setId] = useState<Identita>({ preset: 'catalogo', ...iniziale });
  // pallini: i colori attuali del progetto, poi quelli del tema IED (senza doppioni)
  const campioni = useMemo(() => {
    const visti = new Set<string>();
    return [...coloriIdentita(id), ...TEMA_IED()].filter((c) => !visti.has(c.colore.toLowerCase()) && visti.add(c.colore.toLowerCase()));
  }, [id]);
  const [stato, setStato] = useState('');
  const base = PRESET[id.preset] ?? PRESET.catalogo;
  const imposta = (k: string, v: string) => { setId({ ...id, [k]: v }); setStato('modificato'); };
  const css = useMemo(() => cssIdentita(id as any, (h) => h), [id]);

  return (
    <section className="riquadro">
      <h2>{t('Stile del progetto')}</h2>
      <p className="tenue">{t('Vale per tutte le pagine del progetto. Ogni sezione può comunque avere colori e font suoi.')}</p>
      <div className="stile">
        <div className="campi">
          <label>{t('Punto di partenza')}
            <select value={id.preset} onChange={(e) => imposta('preset', e.target.value)}>
              {Object.entries(PRESET).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}
            </select>
          </label>
          <label>{t('Font dei titoli')}
            <select value={id.font_titoli ?? ''} onChange={(e) => imposta('font_titoli', e.target.value)}>
              <option value="">{base.font_titoli} ({t('punto di partenza')})</option>
              {FONT.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          <FontFile etichetta={t('Titoli')} valore={id.font_titoli_file} progetto={progetto} cambia={(v) => imposta('font_titoli_file', v)} />
          <label>{t('Font del testo')}
            <select value={id.font_testo ?? ''} onChange={(e) => imposta('font_testo', e.target.value)}>
              <option value="">{base.font_testo} ({t('punto di partenza')})</option>
              {FONT.map((f) => <option key={f}>{f}</option>)}
            </select>
          </label>
          <FontFile etichetta={t('Testo')} valore={id.font_testo_file} progetto={progetto} cambia={(v) => imposta('font_testo_file', v)} />
          <div className="stile-colori">
            {COLORI().map(([k, nome]) => <Colore key={k} etichetta={nome} valore={id[k]} base={base[k]} cambia={(v) => imposta(k, v)} campioni={campioni} />)}
          </div>
          {(() => {
            const c = (k: string) => id[k] || base[k];
            const coppie: [string, string, string][] = [['testo', 'sfondo', t('Testo sullo sfondo')], ['testo_su_accento', 'accento', t('Testo sull\'accento')], ['accento', 'sfondo', t('Link e titoli colorati sullo sfondo')]];
            const deboli = coppie.map(([a, b, nome]) => [nome, contrasto(c(a), c(b))] as const).filter(([, r]) => r < 4.5);
            return deboli.length ? <div className="campo__avviso">{t('Leggibilità')}: {deboli.map(([nome, r]) => `${nome} ${r.toFixed(1)}:1`).join(' · ')}. {t('Per i testi normali serve almeno 4,5:1.')}</div> : null;
          })()}
          {docente && (
            <details className="stile-avanzato">
              <summary>{t('CSS avanzato')} <span className="tenue">· {t('per chi conosce il CSS')}</span></summary>
              <textarea rows={6} spellCheck={false} placeholder=".el-testo--titolo { letter-spacing: .05em; }" value={id.css ?? ''} onChange={(e) => imposta('css', e.target.value)} />
              <span className="tenue">{t('Vale solo dentro le pagine di questo progetto.')}</span>
            </details>
          )}
          <div className="modulo__azioni">
            <button type="button" className="bottone bottone--pieno" disabled={stato === 'salvataggio'} onClick={async () => {
              setStato('salvataggio');
              try { await chiedi('identita', { progetto, identita: id }); setStato('salvato'); } catch (e: any) { alert(e.message); setStato('modificato'); }
            }}>{t('Salva lo stile')}</button>
            <button type="button" className="bottone" onClick={() => { setId({ preset: id.preset }); setStato('modificato'); }}>{t('Solo punto di partenza')}</button>
            <span className={stato === 'modificato' ? 'stato stato--attesa' : 'stato'}>{{ modificato: t('Non salvato'), salvataggio: t('Salvataggio…'), salvato: t('Salvato'), '': '' }[stato]}</span>
          </div>
        </div>
        <iframe className="stile-anteprima" title={t('Anteprima dello stile')} srcDoc={ANTEPRIMA(css)} />
      </div>
    </section>
  );
}
