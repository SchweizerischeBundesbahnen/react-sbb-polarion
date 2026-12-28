import { createReadStream, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/*
 * Vite plugin for the extensions' Vitest browser tests, published as `@sbb-polarion/react-sbb-polarion/vite`.
 * Shipped as source, not bundled: Vite loads it in Node.
 *
 * The @font-face rules of this library load Selawik from /polarion/ria/fonts/selawik/, which Polarion serves.
 * The tests run without Polarion, so the dev server answers that path from the copy in fonts/selawik/. Without
 * it the font stack falls back to Liberation Sans, a font Polarion never shows.
 *
 * Usage, in vitest.config.ts only (the production build does not need it):
 *   plugins: [react(), polarionFonts()]
 */
const FONTS_PATH = '/polarion/ria/fonts/selawik/';
const FONTS_FOLDER = new URL('../fonts/selawik/', import.meta.url);

export function polarionFonts() {
  return {
    name: 'sbb-polarion-fonts',
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const path = (request.url ?? '').split('?')[0];
        const name = path.startsWith(FONTS_PATH) ? path.slice(FONTS_PATH.length) : '';
        // Only a plain file name of the folder: no subfolders, no way out of it.
        const file = /^[\w-]+\.ttf$/.test(name) ? fileURLToPath(new URL(name, FONTS_FOLDER)) : '';
        if (!file || !existsSync(file)) {
          next();
          return;
        }
        response.setHeader('Content-Type', 'font/ttf');
        createReadStream(file).pipe(response);
      });
    },
  };
}
