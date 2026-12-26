import type { Plugin } from 'vite';

/**
 * Serves the Selawik font at /polarion/ria/fonts/selawik/, the path Polarion uses, in the Vite dev server of
 * the Vitest browser tests. Add it to `plugins` in vitest.config.ts only.
 */
export declare function polarionFonts(): Plugin;
