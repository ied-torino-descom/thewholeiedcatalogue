// Prepara stile del sito e font per la tela dell'editor visivo (public/editor-tela).
// Parte da solo prima di `npm run dev` e `npm run build`.
import { cpSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';

for (const dst of ['public/editor-tela']) {
rmSync(dst, { recursive: true, force: true });
mkdirSync(`${dst}/font`, { recursive: true });

cpSync('src/styles/sito.css', `${dst}/sito.css`);

// [pacchetto, famiglia, pesi]
const font = [
  ['dm-sans', 'DM Sans', [400, 500, 700, 800]],
  ['unbounded', 'Unbounded', [500, 700, 800]],
  ['inter', 'Inter', [300, 400, 500, 600, 700]],
  ['space-grotesk', 'Space Grotesk', [400, 700]],
  ['syne', 'Syne', [700]],
  ['archivo-black', 'Archivo Black', [400]],
  ['fraunces', 'Fraunces', [400, 700]],
  ['playfair-display', 'Playfair Display', [700]],
  ['instrument-serif', 'Instrument Serif', [400]],
  ['ibm-plex-mono', 'IBM Plex Mono', [400]],
];
let css = '/* generato da scripts/prepara-anteprima.mjs */\n';
for (const [pkg, fam, pesi] of font) {
  for (const w of pesi) {
    const f = `${pkg}-latin-${w}-normal.woff2`;
    cpSync(`node_modules/@fontsource/${pkg}/files/${f}`, `${dst}/font/${f}`);
    css += `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(font/${f}) format('woff2')}\n`;
  }
}
writeFileSync(`${dst}/font.css`, css);
console.log('Stile per l\'anteprima pronto in', dst);
}
