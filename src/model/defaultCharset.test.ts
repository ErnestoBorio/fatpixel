import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import {
  createC64UpperCharset,
  createC64LowerCharset,
  createCp437Charset,
  createBlankCharset,
  createDefaultCharset,
  CHARSET_PRESETS,
} from './defaultCharset';
import { exportCharsetBinary } from './exportBinary';

describe('defaultCharset', () => {
  it('exposes CHARSET_PRESETS with C64 PETSCII Upper, Lower, CP437, and Blank', () => {
    expect(CHARSET_PRESETS.length).toBe(4);
    const ids = CHARSET_PRESETS.map((p) => p.id);
    expect(ids).toContain('c64_upper');
    expect(ids).toContain('c64_lower');
    expect(ids).toContain('cp437');
    expect(ids).toContain('blank');
  });

  describe('createC64UpperCharset', () => {
    it('creates C64 PETSCII Upper charset with correct metadata and colors', () => {
      const g = createC64UpperCharset();
      expect(g.name).toBe('C64 PETSCII Upper');
      expect(g.width).toBe(8);
      expect(g.height).toBe(8);
      expect(g.bpp).toBe(1);
      expect(g.depth).toBe(2);
      expect(g.pixelAspectRatio).toBe('1:1');
      expect(g.palette.id).toBe('c64-pepto');
      expect(g.slots).toEqual([6, 14]);

      const info = g.charsetInfo();
      expect(info).not.toBeNull();
      expect(info?.charCount).toBe(256);
      expect(info?.columns).toBe(16);
      expect(info?.charWidth).toBe(8);
      expect(info?.charHeight).toBe(8);
    });

    it('verifies C64 Uppercase glyphs (Char 0 = @, Char 1 = A, Char 32 = Space, Char 65 = Graphic, Char 128 = Inverted @)', () => {
      const g = createC64UpperCharset();

      // Char 0: @
      // Row 0: ..####.. -> bits 2,3,4,5 = 1
      expect(g.getCharPixel(0, 0, 0)).toBe(0);
      expect(g.getCharPixel(0, 2, 0)).toBe(1);
      expect(g.getCharPixel(0, 3, 0)).toBe(1);
      expect(g.getCharPixel(0, 4, 0)).toBe(1);
      expect(g.getCharPixel(0, 5, 0)).toBe(1);
      expect(g.getCharPixel(0, 7, 0)).toBe(0);

      // Char 1: Uppercase 'A'
      // Row 0: ...##... -> bits 3,4 = 1
      expect(g.getCharPixel(1, 3, 0)).toBe(1);
      expect(g.getCharPixel(1, 4, 0)).toBe(1);
      expect(g.getCharPixel(1, 0, 0)).toBe(0);
      // Row 3: .######.
      for (let x = 1; x <= 6; x++) {
        expect(g.getCharPixel(1, x, 3)).toBe(1);
      }

      // Char 32: Space (empty, all 0)
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          expect(g.getCharPixel(32, x, y)).toBe(0);
        }
      }

      // Char 65: Graphic char (triangle/spade in uppercase mode, not letter 'A')
      // Row 0: ....#... -> bit 4 = 1
      expect(g.getCharPixel(65, 4, 0)).toBe(1);
      expect(g.getCharPixel(65, 3, 0)).toBe(0);

      // Char 129: Inverted 'A' (exact bitwise inverse of Char 1)
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          expect(g.getCharPixel(129, x, y)).toBe(g.getCharPixel(1, x, y) === 1 ? 0 : 1);
        }
      }
    });

    it('exports to binary exactly matching c64_upper.bin (2048 bytes)', () => {
      const g = createC64UpperCharset();
      const bin = exportCharsetBinary(g);
      expect(bin.length).toBe(2048);

      const diskBin = fs.readFileSync(path.resolve(__dirname, '../assets/c64_upper.bin'));
      expect(Buffer.from(bin).equals(diskBin)).toBe(true);
    });
  });

  describe('createC64LowerCharset', () => {
    it('creates C64 PETSCII Lower charset with correct metadata and colors', () => {
      const g = createC64LowerCharset();
      expect(g.name).toBe('C64 PETSCII Lower');
      expect(g.width).toBe(8);
      expect(g.height).toBe(8);
      expect(g.bpp).toBe(1);
      expect(g.palette.id).toBe('c64-pepto');
      expect(g.slots).toEqual([6, 14]);

      const info = g.charsetInfo();
      expect(info?.charCount).toBe(256);
      expect(info?.charWidth).toBe(8);
      expect(info?.charHeight).toBe(8);
    });

    it('verifies C64 Lowercase glyphs (Char 1 = lowercase a, Char 65 = Uppercase A)', () => {
      const g = createC64LowerCharset();

      // Char 1: Lowercase 'a'
      // Row 0 and 1 are empty
      for (let x = 0; x < 8; x++) {
        expect(g.getCharPixel(1, x, 0)).toBe(0);
        expect(g.getCharPixel(1, x, 1)).toBe(0);
      }
      // Row 2 has ..####..
      expect(g.getCharPixel(1, 2, 2)).toBe(1);
      expect(g.getCharPixel(1, 3, 2)).toBe(1);
      expect(g.getCharPixel(1, 4, 2)).toBe(1);
      expect(g.getCharPixel(1, 5, 2)).toBe(1);

      // Char 65: Uppercase 'A' in lowercase mode
      // Row 0: ...##...
      expect(g.getCharPixel(65, 3, 0)).toBe(1);
      expect(g.getCharPixel(65, 4, 0)).toBe(1);
      expect(g.getCharPixel(65, 0, 0)).toBe(0);
      // Row 3: .######.
      for (let x = 1; x <= 6; x++) {
        expect(g.getCharPixel(65, x, 3)).toBe(1);
      }

      // Char 129: Inverted lowercase 'a'
      for (let y = 0; y < 8; y++) {
        for (let x = 0; x < 8; x++) {
          expect(g.getCharPixel(129, x, y)).toBe(g.getCharPixel(1, x, y) === 1 ? 0 : 1);
        }
      }
    });

    it('exports to binary exactly matching c64_lower.bin (2048 bytes)', () => {
      const g = createC64LowerCharset();
      const bin = exportCharsetBinary(g);
      expect(bin.length).toBe(2048);

      const diskBin = fs.readFileSync(path.resolve(__dirname, '../assets/c64_lower.bin'));
      expect(Buffer.from(bin).equals(diskBin)).toBe(true);
    });
  });

  describe('createCp437Charset', () => {
    it('creates CP437 charset (9×16, CGA Cool palette, black bg, white fg)', () => {
      const g = createCp437Charset();
      expect(g.name).toBe('CP437');
      expect(g.width).toBe(9);
      expect(g.height).toBe(16);
      expect(g.bpp).toBe(1);
      expect(g.palette.id).toBe('cga-cool');
      expect(g.slots).toEqual([0, 3]);
      expect(g.charsetInfo()?.charCount).toBe(256);
    });
  });

  describe('createBlankCharset', () => {
    it('creates empty charset with specified size', () => {
      const g = createBlankCharset('Empty Font', 8, 8);
      expect(g.name).toBe('Empty Font');
      expect(g.width).toBe(8);
      expect(g.height).toBe(8);
      expect(g.charsetInfo()?.charCount).toBe(256);
      expect(g.pixels.every((p) => p === 0)).toBe(true);
    });
  });

  describe('createDefaultCharset', () => {
    it('defaults to C64 PETSCII Upper charset when called without arguments', () => {
      const g = createDefaultCharset();
      expect(g.name).toBe('C64 PETSCII Upper');
      expect(g.width).toBe(8);
      expect(g.height).toBe(8);
      expect(g.palette.id).toBe('c64-pepto');
      expect(g.slots).toEqual([6, 14]);
    });

    it('creates presets by preset ID', () => {
      const upper = createDefaultCharset('c64_upper', 'Custom Upper');
      expect(upper.name).toBe('Custom Upper');
      expect(upper.width).toBe(8);

      const lower = createDefaultCharset('c64_lower', 'Custom Lower');
      expect(lower.name).toBe('Custom Lower');
      expect(lower.width).toBe(8);

      const cp437 = createDefaultCharset('cp437', 'Custom CP437');
      expect(cp437.name).toBe('Custom CP437');
      expect(cp437.width).toBe(9);
      expect(cp437.height).toBe(16);

      const blank = createDefaultCharset('blank', 'Blank');
      expect(blank.name).toBe('Blank');
      expect(blank.width).toBe(8);
    });
  });
});
