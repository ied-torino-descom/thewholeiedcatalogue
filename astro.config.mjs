import { defineConfig } from 'astro/config';
import react from '@astrojs/react';
import editorLocale from './integrations/editor-locale.mjs';

// Per GitHub Pages in una sottocartella: base: '/nome-repo'
export default defineConfig({
  site: 'https://catalogo.example.org',
  trailingSlash: 'always',
  devToolbar: { enabled: false }, // la barra di sviluppo di Astro in basso: non serve
  build: { format: 'directory' },
  // react serve solo all'editor visivo (/editor/); le pagine del sito restano HTML statico
  integrations: [react(), editorLocale()],
});
