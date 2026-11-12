import defaultSpriteCsv from '../assets/default_sprite.csv?raw';
import logoSpriteCsv from '../assets/logo_sprite.csv?raw';
import { parseCsvToGraphic } from './importCsv';
import type { Graphic } from './graphic';

/**
 * Creates the default sprite used to initialize a new FatPixel project.
 * Loaded from the exported FatPixel sprite CSV (160×200, 8 bpp, 2:1 fat pixel aspect ratio, VGA 256 palette).
 */
export function createDefaultSprite(): Graphic {
  return parseCsvToGraphic(defaultSpriteCsv, {
    name: "Ghosts 'n' Goblins",
    paletteId: 'vga',
    pixelAspectRatio: '2:1',
    bpp: 8,
  });
}

/**
 * Creates the default FatPixel logo sprite (18×17, 2 bpp, 2:1 pixel aspect ratio, Drean 64 palette, blue background).
 */
export function createLogoSprite(): Graphic {
  const g = parseCsvToGraphic(logoSpriteCsv, {
    name: 'FatPixel',
    paletteId: 'drean-64',
    pixelAspectRatio: '2:1',
    bpp: 2,
    slots: [1, 0, 9, 7],
  });
  g.palette = { kind: 'builtin', id: 'drean-64' };
  g.bpp = 2;
  g.depth = 4;
  g.pixelAspectRatio = '2:1';
  g.pixelMode = 'wide';
  g.slots = [1, 0, 9, 7];
  return g;
}

/**
 * Returns the default graphics loaded when creating a new project.
 * "Ghosts 'n' Goblins" is the first graphic (selected by default), followed by "FatPixel".
 */
export function createDefaultGraphics(): Graphic[] {
  return [createDefaultSprite(), createLogoSprite()];
}

