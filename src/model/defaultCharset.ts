import cp437Csv from '../assets/cp437.csv?raw';
import c64UpperCsv from '../assets/c64_upper.csv?raw';
import c64LowerCsv from '../assets/c64_lower.csv?raw';
import { parseCsvToGraphic } from './importCsv';
import { Graphic } from './graphic';

export type CharsetPresetType = 'c64_upper' | 'c64_lower' | 'cp437' | 'blank';

export interface CharsetPresetInfo {
  id: CharsetPresetType;
  label: string;
  description: string;
  width: number;
  height: number;
  paletteId: string;
}

export const CHARSET_PRESETS: CharsetPresetInfo[] = [
  {
    id: 'c64_upper',
    label: 'C64 PETSCII Upper',
    description: '8×8, 256 chars, C64 palette, blue bg, light blue fg',
    width: 8,
    height: 8,
    paletteId: 'c64-pepto',
  },
  {
    id: 'c64_lower',
    label: 'C64 PETSCII Lower',
    description: '8×8, 256 chars, C64 palette, blue bg, light blue fg',
    width: 8,
    height: 8,
    paletteId: 'c64-pepto',
  },
  {
    id: 'cp437',
    label: 'CP437 IBM PC',
    description: '9×16, 256 chars, CGA Cool palette, black bg, white fg',
    width: 9,
    height: 16,
    paletteId: 'cga-cool',
  },
  {
    id: 'blank',
    label: 'Blank Charset',
    description: '8×8, 256 chars (empty)',
    width: 8,
    height: 8,
    paletteId: 'c64-pepto',
  },
];

/**
 * Creates the Commodore 64 PETSCII Upper charset (8×8, 256 chars, 1 bpp, C64 palette).
 * Character codes 0..255 follow standard Commodore PETSCII uppercase/graphics ROM layout.
 */
export function createC64UpperCharset(name = 'C64 PETSCII Upper'): Graphic {
  const g = parseCsvToGraphic(c64UpperCsv, {
    name,
    paletteId: 'c64-pepto',
    pixelAspectRatio: '1:1',
    bpp: 1,
  });
  g.palette = { kind: 'builtin', id: 'c64-pepto' };
  g.bpp = 1;
  g.depth = 2;
  g.slots = [6, 14];
  return g;
}

/**
 * Creates the Commodore 64 PETSCII Lower charset (8×8, 256 chars, 1 bpp, C64 palette).
 * Character codes 0..255 follow standard Commodore PETSCII lowercase/uppercase ROM layout.
 */
export function createC64LowerCharset(name = 'C64 PETSCII Lower'): Graphic {
  const g = parseCsvToGraphic(c64LowerCsv, {
    name,
    paletteId: 'c64-pepto',
    pixelAspectRatio: '1:1',
    bpp: 1,
  });
  g.palette = { kind: 'builtin', id: 'c64-pepto' };
  g.bpp = 1;
  g.depth = 2;
  g.slots = [6, 14];
  return g;
}

/**
 * Creates the default CP437 (IBM PC Extended ASCII) charset graphic.
 * Loaded from the exported FatPixel charset CSV (9×16, 256 chars, 1 bpp, 1:1, CGA Cool palette).
 */
export function createCp437Charset(name = 'CP437'): Graphic {
  const g = parseCsvToGraphic(cp437Csv, {
    name,
    paletteId: 'cga-cool',
    pixelAspectRatio: '1:1',
    bpp: 1,
  });
  g.palette = { kind: 'builtin', id: 'cga-cool' };
  g.bpp = 1;
  g.depth = 2;
  g.slots = [0, 3];
  return g;
}

/**
 * Creates a blank charset graphic (default 8×8, 256 chars, 1 bpp).
 */
export function createBlankCharset(name = 'Blank Charset', width = 8, height = 8): Graphic {
  return Graphic.newCharset(name, width, height, 256, 16);
}

/**
 * Creates a default charset graphic by preset type or custom name.
 * Default preset is C64 PETSCII Upper ('c64_upper').
 */
export function createDefaultCharset(
  presetOrName: CharsetPresetType | string = 'c64_upper',
  customName?: string
): Graphic {
  switch (presetOrName) {
    case 'c64_upper':
      return createC64UpperCharset(customName ?? 'C64 PETSCII Upper');
    case 'c64_lower':
      return createC64LowerCharset(customName ?? 'C64 PETSCII Lower');
    case 'cp437':
      return createCp437Charset(customName ?? 'CP437');
    case 'blank':
      return createBlankCharset(customName ?? 'Blank Charset');
    default:
      if (presetOrName.toLowerCase().includes('cp437')) {
        return createCp437Charset(customName ?? presetOrName);
      }
      if (presetOrName.toLowerCase().includes('lower')) {
        return createC64LowerCharset(customName ?? presetOrName);
      }
      return createC64UpperCharset(customName ?? presetOrName);
  }
}

