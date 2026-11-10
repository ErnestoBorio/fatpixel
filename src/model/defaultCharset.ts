import cp437Csv from '../assets/cp437.csv?raw';
import { parseCsvToGraphic } from './importCsv';
import type { Graphic } from './graphic';

/**
 * Creates the default CP437 (IBM PC Extended ASCII) charset graphic.
 * Loaded from the exported FatPixel charset CSV (9×16, 256 chars, 1 bpp, 1:1, VGA palette).
 */
export function createDefaultCharset(name = 'CP437'): Graphic {
  return parseCsvToGraphic(cp437Csv, {
    name,
    paletteId: 'vga',
    pixelAspectRatio: '1:1',
    bpp: 1,
  });
}
