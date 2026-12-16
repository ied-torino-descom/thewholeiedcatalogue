import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

// Il pannello salva i campi lasciati vuoti come '' (o null): li trattiamo come "non impostati",
// così valgono i valori predefiniti e il sito non si blocca.
const vuoto = (v: unknown) => (v === '' || v === null ? undefined : v);
const opt = <T extends z.ZodTypeAny>(t: T) => z.preprocess(vuoto, t.optional());
const def = <T extends z.ZodTypeAny>(t: T) => z.preprocess(vuoto, t);

const sfondo = opt(z.enum(['tenue', 'accento', 'scuro', 'nessuno']));
const allineamento = opt(z.enum(['sinistra', 'centro', 'destra']));
const colore = opt(z.string());

// Stile della fascia, comune a tutti i blocchi: sfondo predefinito o personalizzato
const fascia = {
  sfondo, allineamento,
  colore_sfondo: colore,
  immagine_sfondo: opt(z.string()),
  velo: opt(z.number().min(0).max(90)),   // velo scuro sopra l'immagine di sfondo, in %
  colore_velo: colore,
  colore_testo: colore,
};

// Elementi dentro le colonne del blocco "Righe e colonne"
const elemento = z.discriminatedUnion('tipo', [
  z.object({
    tipo: z.literal('testo'), corpo: def(z.string().default('')),
    stile: def(z.enum(['piccolo', 'normale', 'medio', 'grande', 'titolo', 'titolo-xl']).default('normale')),
    font: opt(z.string()), colore: colore,
    allineamento: opt(z.enum(['sinistra', 'centro', 'destra', 'giustificato'])),
  }),
  z.object({
    tipo: z.literal('immagine'), immagine: def(z.string().default('')), didascalia: opt(z.string()),
    alt: opt(z.string()),           // testo alternativo per chi non vede l'immagine
    ingrandibile: opt(z.boolean()), // true: pulsante per vederla intera (di base no)
    proporzione: opt(z.string()),   // "originale" o es. "4/3", "132/171"
    dimensione: opt(z.enum(['25', '33', '50', '66', '75', '100'])),  // larghezza nella colonna (Small 33, Medium 50)
    posizione: opt(z.string()),     // punto di ritaglio, es. "50% 30%"
    zoom: opt(z.number()),          // ingrandimento dentro il riquadro, 100 = nessuno
    link: opt(z.string()),
  }),
  z.object({ tipo: z.literal('embed'), url: def(z.string().default('')), altezza: opt(z.number()) }),
  z.object({ tipo: z.literal('pulsante'), testo: def(z.string().default('')), link: opt(z.string()) }),
  z.object({ tipo: z.literal('spazio'), altezza: def(z.number().default(24)) }),
  // riquadro in evidenza (es. "Nota bene"): titoletto facoltativo e testo
  z.object({
    tipo: z.literal('evidenza'), titolo: opt(z.string()), corpo: def(z.string().default('')),
    variante: opt(z.enum(['tenue', 'pieno'])),
    sfondo: opt(z.string()), testo: opt(z.string()),   // colori personalizzati (sostituiscono quelli della variante)
  }),
  // materiale scaricabile (PDF, presentazioni, archivi…)
  z.object({
    tipo: z.literal('file'), file: def(z.string().default('')), titolo: opt(z.string()),
    descrizione: opt(z.string()), peso: opt(z.number()),
  }),
]);

const colonna = z.object({
  larghezza: def(z.number().min(1).max(12).default(6)),
  spazio_prima: def(z.number().min(0).max(11).default(0)),
  elementi: def(z.array(elemento).default([])),
});

const blocco = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('testo'), ...fascia, corpo: def(z.string().default('')) }),
  z.object({
    tipo: z.literal('immagine'), ...fascia,
    immagine: z.string(), didascalia: opt(z.string()), alt: opt(z.string()), ingrandibile: opt(z.boolean()),
    larghezza: def(z.enum(['piena', 'testo', 'bordo']).default('piena')),
    dimensione: opt(z.enum(['25', '33', '50', '66', '75', '100'])),
    proporzione: opt(z.string()),
  }),
  z.object({
    tipo: z.literal('media_testo'), ...fascia,
    immagine: z.string(), alt: opt(z.string()), ingrandibile: opt(z.boolean()), corpo: def(z.string().default('')),
    lato_immagine: def(z.enum(['sinistra', 'destra']).default('sinistra')),
  }),
  z.object({
    tipo: z.literal('griglia'), ...fascia,
    colonne: def(z.number().min(1).max(6).default(3)),
    ingrandibile: opt(z.boolean()),
    elementi: def(z.array(z.object({ immagine: z.string(), didascalia: opt(z.string()), alt: opt(z.string()) })).default([])),
  }),
  z.object({
    tipo: z.literal('embed'), ...fascia,
    url: def(z.string().default('')), proporzione: def(z.enum(['16:9', '4:3', '1:1', '9:16']).default('16:9')),
  }),
  z.object({
    tipo: z.literal('riga'), ...fascia,
    altezza: opt(z.enum(['auto', 'media', 'alta', 'schermo'])),
    allineamento_verticale: opt(z.enum(['alto', 'centro', 'basso'])),
    colonne: def(z.array(colonna).default([])),
  }),
]);

// Identità di progetto: ogni campo è facoltativo e sovrascrive il preset
const identita = z.object({
  preset: def(z.string().default('catalogo')),
  font_titoli: opt(z.string()),        // nome dalla lista curata
  font_titoli_file: opt(z.string()),   // oppure .woff2 caricato dallo studente
  font_testo: opt(z.string()),
  font_testo_file: opt(z.string()),
  sfondo: opt(z.string()),
  testo: opt(z.string()),
  accento: opt(z.string()),
  tenue: opt(z.string()),
  testo_su_accento: opt(z.string()),
  sfondo_media: opt(z.string()),
  css: opt(z.string()),
}).default({ preset: 'catalogo' });

const base = {
  titolo: z.string(),
  titolo_esteso: opt(z.string()),
  intestazione: opt(z.enum(['automatica', 'nessuna'])),
  sottotitolo: opt(z.string()),
  copertina: opt(z.string()),
  ordine: def(z.number().default(99)),
  blocchi: def(z.array(blocco).default([])),
  migrato_da: opt(z.string()),
  nascosta_menu: opt(z.boolean()),   // la pagina esiste ma non compare nel menu laterale
  testata_sfondo: opt(z.string()),   // colori dell'intestazione (se vuoti: quelli predefiniti)
  testata_testo: opt(z.string()),
};

const catalogo = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/catalogo' }),
  schema: z.object({ ...base, genitore: opt(z.string()), solo_menu: opt(z.boolean()), tipo_pagina: opt(z.enum(['corso', 'anno', 'sezione', 'pagina'])), abstract: opt(z.string()), docenti: opt(z.array(z.string())) }),
});

const progetti = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/progetti' }),
  schema: z.object({
    ...base,
    corso: z.string(),
    anno: z.string(),
    autori: opt(z.array(z.string())),
    anteprima: opt(z.string()),        // immagine delle schede (800 × 700)
    identita: def(identita),
  }),
});

const fasi = defineCollection({
  loader: glob({ pattern: '*.md', base: './src/content/fasi' }),
  schema: z.object({ ...base, progetto: z.string(), sotto: opt(z.string()) }),
});

export const collections = { catalogo, progetti, fasi };
