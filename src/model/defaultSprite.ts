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
 * Creates the default FatPixel logo sprite (36×17, 8 bpp, 1:1 pixel aspect ratio, VGA 256 palette).
 */
export function createLogoSprite(): Graphic {
  return parseCsvToGraphic(logoSpriteCsv, {
    name: 'FatPixel',
    paletteId: 'vga',
    pixelAspectRatio: '1:1',
    bpp: 8,
  });
}

/**
 * Returns the default graphics loaded when creating a new project.
 * "Ghosts 'n' Goblins" is the first graphic (selected by default), followed by "FatPixel".
 */
export function createDefaultGraphics(): Graphic[] {
  return [createDefaultSprite(), createLogoSprite()];
}

