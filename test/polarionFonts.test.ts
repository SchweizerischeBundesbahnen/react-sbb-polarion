import { describe, expect, it } from 'vitest';

// The plugin of vite/index.js serves Selawik in this test run, as it does in the extensions' runs.
describe('polarionFonts', () => {
  it('serves the Selawik files at the path Polarion uses', async () => {
    const response = await fetch('/polarion/ria/fonts/selawik/selawk.ttf');

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('font/ttf');
    // A TrueType file starts with the version 1.0 tag.
    expect([...new Uint8Array(await response.arrayBuffer()).slice(0, 4)]).toEqual([0, 1, 0, 0]);
  });

  it('serves no file outside the font folder', async () => {
    const response = await fetch('/polarion/ria/fonts/selawik/..%2F..%2Fpackage.json');

    expect(response.headers.get('content-type')).not.toBe('font/ttf');
  });

  it('lets the @font-face rules of the library load the regular and the bold face', async () => {
    await import('../src/generic/css/control-tokens.css');

    const regular = await document.fonts.load('16px Selawik');
    const bold = await document.fonts.load('bold 16px Selawik');

    // The setup file imports the library CSS too, so each face can be declared more than once.
    expect(regular.length).toBeGreaterThan(0);
    expect(regular.every((face) => face.status === 'loaded' && face.weight === '400')).toBe(true);
    expect(bold.length).toBeGreaterThan(0);
    expect(bold.every((face) => face.status === 'loaded' && face.weight === '700')).toBe(true);
  });
});
