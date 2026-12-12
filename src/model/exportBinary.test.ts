import { describe, it, expect } from 'vitest';
import { Graphic } from './graphic';
import {
  exportScreenCharsBinary,
  exportScreenColorsBinary,
  exportScreenCombinedBinary,
  exportCharsetBinary,
  exportSpriteBinary,
  exportGraphicBinary,
} from './exportBinary';

describe('exportBinary', () => {
  it('exports Screen characters, colors, and combined binary correctly', () => {
    // 4 columns, 3 rows, 1 bpp (depth = 2)
    const screen = Graphic.newScreen('TestScreen', 4, 3, undefined, 2, 'hires');
    screen.setScreenChar(0, 0, 65);
    screen.setScreenChar(1, 0, 66);
    screen.setScreenChar(3, 2, 90);

    screen.setScreenCellColor(0, 0, 0, 0); // slot 0 = 0 (black)
    screen.setScreenCellColor(0, 0, 1, 1); // slot 1 = 1 (white)
    screen.setScreenCellColor(3, 2, 1, 5); // slot 1 = 5 (green)

    const charsBin = exportScreenCharsBinary(screen);
    expect(charsBin.length).toBe(12);
    expect(charsBin[0]).toBe(65);
    expect(charsBin[1]).toBe(66);
    expect(charsBin[11]).toBe(90);

    const colors0Bin = exportScreenColorsBinary(screen, 0);
    expect(colors0Bin.length).toBe(12);
    expect(colors0Bin[0]).toBe(0);

    const colors1Bin = exportScreenColorsBinary(screen, 1);
    expect(colors1Bin.length).toBe(12);
    expect(colors1Bin[0]).toBe(1);
    expect(colors1Bin[11]).toBe(5);

    const combined = exportScreenCombinedBinary(screen);
    // 12 bytes chars + 12 bytes slot 0 + 12 bytes slot 1 = 36 bytes
    expect(combined.length).toBe(36);
    expect(combined[0]).toBe(65);
    expect(combined[11]).toBe(90);
    expect(combined[12]).toBe(0); // slot 0 cell 0
    expect(combined[24]).toBe(1); // slot 1 cell 0
    expect(combined[35]).toBe(5); // slot 1 cell 11

    const generic = exportGraphicBinary(screen);
    expect(generic).toEqual(combined);
  });

  it('exports Charset binary as packed ROM bytes', () => {
    // 8x8 chars, 2 chars count, 1bpp
    const charset = Graphic.newCharset('TestFont', 8, 8, 2, 2);
    // In char 0, row 0: set pixels 0 and 7 to 1 (binary %10000001 = 0x81 = 129)
    charset.setCharPixel(0, 0, 0, 1);
    charset.setCharPixel(0, 7, 0, 1);

    const bin = exportCharsetBinary(charset);
    // 2 chars * 8 rows * 1 byte/row = 16 bytes
    expect(bin.length).toBe(16);
    expect(bin[0]).toBe(0x81);
    expect(bin[1]).toBe(0);
  });

  it('exports Sprite binary as packed bytes', () => {
    // 16x2 sprite, 1bpp
    const sprite = Graphic.newSprite('TestSprite', 16, 2, 2, 'hires');
    // Row 0: pixel 0 to 1 -> byte 0 is 0x80 (128)
    sprite.set(0, 0, 1);

    const bin = exportSpriteBinary(sprite);
    // 2 rows * 2 bytes/row = 4 bytes
    expect(bin.length).toBe(4);
    expect(bin[0]).toBe(0x80);
    expect(bin[1]).toBe(0x00);
  });

  it('exports 5bpp, 6bpp, and 7bpp Sprites and Charsets as 1 byte per pixel', () => {
    for (const [bpp, depth, sampleVal] of [
      [5, 32, 31],
      [6, 64, 63],
      [7, 128, 127],
    ] as const) {
      const sprite = Graphic.newSprite(`S${bpp}`, 4, 2, depth, 'hires');
      sprite.set(0, 0, 1);
      sprite.set(1, 0, sampleVal);
      sprite.set(3, 1, 17);

      const bin = exportSpriteBinary(sprite);
      expect(bin.length).toBe(8);
      expect(bin[0]).toBe(1);
      expect(bin[1]).toBe(sampleVal);
      expect(bin[7]).toBe(17);

      const cs = Graphic.newCharset(`CS${bpp}`, 4, 2, 2, 2);
      cs.setBpp(bpp);
      cs.setCharPixel(0, 2, 1, sampleVal);
      const csBin = exportCharsetBinary(cs);
      expect(csBin.length).toBe(16);
      expect(csBin[6]).toBe(sampleVal);
    }
  });
});
