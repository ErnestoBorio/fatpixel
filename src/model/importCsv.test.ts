import { describe, it, expect } from 'vitest';
import { parseCsvToGraphic } from './importCsv';
import { exportGraphicToCsv } from './exportCsv';
import { Graphic } from './graphic';
import { createDefaultSprite, createLogoSprite } from './defaultSprite';
import { Project } from './project';
import { getBuiltinPalette } from './palette';
import { slotColor } from './render';

describe('importCsv', () => {
  it('parses basic CSV pixel grid with Fatpixel header into a Graphic sprite', () => {
    const csv = `
# Fatpixel; sprite; test_cross; 3x3; 1bpp; 1:1; Commodore 64
0, 1, 0
1, 0, 1
0, 1, 0
    `.trim();

    const g = parseCsvToGraphic(csv);
    expect(g.name).toBe('test_cross');
    expect(g.width).toBe(3);
    expect(g.height).toBe(3);
    expect(g.bpp).toBe(1);
    expect(g.depth).toBe(2);
    expect(g.pixelAspectRatio).toBe('1:1');
    expect(g.get(0, 0)).toBe(0);
    expect(g.get(1, 0)).toBe(1);
    expect(g.get(1, 1)).toBe(0);
  });

  it('reads 8bpp and VGA palette from header', () => {
    const csv = `
# Fatpixel; sprite; test_vga; 3x2; 8bpp; 1:1; VGA
16, 15, 250
14, 62, 111
    `.trim();

    const g = parseCsvToGraphic(csv);
    expect(g.name).toBe('test_vga');
    expect(g.width).toBe(3);
    expect(g.height).toBe(2);
    expect(g.bpp).toBe(8);
    expect(g.depth).toBe(256);
    expect(g.palette.id).toBe('vga');
    expect(g.get(0, 0)).toBe(16);
    expect(g.get(2, 0)).toBe(250);
  });

  it('parses the default FatPixel sprite correctly', () => {
    const sprite = createDefaultSprite();
    expect(sprite.name).toBe("Ghosts 'n' Goblins");
    expect(sprite.width).toBe(160);
    expect(sprite.height).toBe(200);
    expect(sprite.bpp).toBe(8);
    expect(sprite.depth).toBe(256);
    expect(sprite.pixelAspectRatio).toBe('2:1');
    expect(sprite.palette.id).toBe('vga');
    expect(sprite.pixels.length).toBe(160 * 200);

    // Verify key pixel indices
    expect(sprite.get(0, 0)).toBe(16); // black background
    expect(sprite.get(150, 0)).toBe(15); // white text at top right
  });

  it('parses the default FatPixel logo sprite correctly', () => {
    const logo = createLogoSprite();
    expect(logo.name).toBe('FatPixel');
    expect(logo.width).toBe(18);
    expect(logo.height).toBe(17);
    expect(logo.bpp).toBe(2);
    expect(logo.depth).toBe(4);
    expect(logo.pixelAspectRatio).toBe('2:1');
    expect(logo.palette.id).toBe('drean16');
    expect(logo.slots).toEqual([1, 0, 9, 7]);
    expect(logo.pixels.length).toBe(18 * 17);

    // Verify key pixel indices in logo (18x17)
    expect(logo.get(0, 0)).toBe(0); // blue background (slot 0 -> color 1)
    expect(logo.get(8, 0)).toBe(1); // black outline top (slot 1 -> color 0)
    expect(logo.get(9, 5)).toBe(3); // white eye (slot 3 -> color 7)
    expect(logo.get(8, 4)).toBe(2); // brown fur (slot 2 -> color 9)

    // Verify rendered colors via Drean16 palette
    const dreanPal = getBuiltinPalette('drean16')!;
    expect(slotColor(logo, dreanPal, 0)).toEqual({ r: 0, g: 0, b: 255 }); // Blue background
    expect(slotColor(logo, dreanPal, 1)).toEqual({ r: 0, g: 0, b: 0 });   // Black outline
    expect(slotColor(logo, dreanPal, 2)).toEqual({ r: 139, g: 69, b: 19 }); // Brown fur
    expect(slotColor(logo, dreanPal, 3)).toEqual({ r: 255, g: 255, b: 255 }); // White eye
  });

  it('initializes a new Project with the default sprites', () => {
    const project = new Project();
    expect(project.graphics.length).toBe(2);

    const initialGraphic = project.graphics[0];
    expect(initialGraphic.name).toBe("Ghosts 'n' Goblins");
    expect(initialGraphic.width).toBe(160);
    expect(initialGraphic.height).toBe(200);
    expect(initialGraphic.bpp).toBe(8);
    expect(initialGraphic.pixelAspectRatio).toBe('2:1');
    expect(initialGraphic.palette.id).toBe('vga');

    const logoGraphic = project.graphics[1];
    expect(logoGraphic.name).toBe('FatPixel');
    expect(logoGraphic.width).toBe(18);
    expect(logoGraphic.height).toBe(17);
    expect(logoGraphic.bpp).toBe(2);
    expect(logoGraphic.depth).toBe(4);
    expect(logoGraphic.pixelAspectRatio).toBe('2:1');
    expect(logoGraphic.palette.id).toBe('drean16');
    expect(logoGraphic.slots).toEqual([1, 0, 9, 7]);
  });

  it('throws an error on empty CSV', () => {
    expect(() => parseCsvToGraphic('')).toThrow('empty');
  });

  it('throws a descriptive error when CSV lacks the # Fatpixel header', () => {
    const headerlessCsv = `
0, 1, 0
1, 0, 1
0, 1, 0
    `.trim();
    expect(() => parseCsvToGraphic(headerlessCsv)).toThrow(/Missing required FatPixel header/i);
  });

  it('exports and imports a Charset with # Fatpixel header in sequential ROM order', () => {
    const charset = Graphic.newCharset('PETSCII', 8, 8, 256, 16);
    charset.palette = { kind: 'builtin', id: 'drean16' };
    charset.pixelAspectRatio = '1:1';
    // Draw a pattern in Char 0
    charset.setCharPixel(0, 0, 0, 1);
    charset.setCharPixel(0, 7, 7, 1);
    // Draw a pattern in Char 1
    charset.setCharPixel(1, 3, 3, 1);
    charset.setCharPixel(1, 4, 4, 1);

    const csv = exportGraphicToCsv(charset);
    const lines = csv.trim().split('\n');
    expect(lines.length).toBe(1 + 256 * 8); // 1 header line + 2048 scanlines

    // Verify header line
    expect(lines[0]).toBe('# Fatpixel; charset; PETSCII; 8x8; 1bpp; 1:1; Drean16');

    // Verify Char 0 scanline 0 (line 1)
    expect(lines[1]).toBe('1,0,0,0,0,0,0,0');
    // Verify Char 0 scanline 7 (line 1 + 7 = 8)
    expect(lines[8]).toBe('0,0,0,0,0,0,0,1');
    // Verify Char 1 scanline 3 (line 1 + 8 + 3 = 12)
    expect(lines[12]).toBe('0,0,0,1,0,0,0,0');
    // Verify Char 1 scanline 4 (line 1 + 8 + 4 = 13)
    expect(lines[13]).toBe('0,0,0,0,1,0,0,0');

    // Round-trip import without passing options: all metadata should be inferred from header!
    const imported = parseCsvToGraphic(csv);
    expect(imported.isCharset()).toBe(true);
    expect(imported.name).toBe('PETSCII');
    expect(imported.width).toBe(8);
    expect(imported.height).toBe(8);
    expect(imported.bpp).toBe(1);
    expect(imported.pixelAspectRatio).toBe('1:1');
    expect(imported.palette.id).toBe('drean16');
    expect(imported.charsetInfo()?.charCount).toBe(256);
    expect(imported.getCharPixel(0, 0, 0)).toBe(1);
    expect(imported.getCharPixel(0, 7, 7)).toBe(1);
    expect(imported.getCharPixel(1, 3, 3)).toBe(1);
    expect(imported.getCharPixel(1, 4, 4)).toBe(1);
    expect(imported.getCharPixel(0, 1, 0)).toBe(0);
  });

  it('exports and imports a Sprite with # Fatpixel header', () => {
    const sprite = Graphic.newSprite('Dragon', 24, 21, 4, 'wide'); // 2bpp, 2:1
    sprite.palette = { kind: 'builtin', id: 'c64-pepto' };
    sprite.set(0, 0, 1);
    sprite.set(23, 20, 3);

    const csv = exportGraphicToCsv(sprite);
    const lines = csv.trim().split('\n');
    expect(lines.length).toBe(1 + 21); // 1 header line + 21 rows

    // Verify header line
    expect(lines[0]).toBe('# Fatpixel; sprite; Dragon; 24x21; 2bpp; 2:1; Commodore 64');
    expect(lines[1].split(',').length).toBe(24);

    // Round-trip import without options
    const imported = parseCsvToGraphic(csv);
    expect(imported.isSprite()).toBe(true);
    expect(imported.name).toBe('Dragon');
    expect(imported.width).toBe(24);
    expect(imported.height).toBe(21);
    expect(imported.bpp).toBe(2);
    expect(imported.pixelAspectRatio).toBe('2:1');
    expect(imported.palette.id).toBe('c64-pepto');
    expect(imported.get(0, 0)).toBe(1);
    expect(imported.get(23, 20)).toBe(3);
  });

  it('exports and imports a Screen with # Fatpixel header, characters and cell colors', () => {
    const screen = Graphic.newScreen('Title Screen', 4, 3, 'MyCharset', 2, 'hires');
    screen.setScreenChar(0, 0, 65); // 'A'
    screen.setScreenChar(1, 0, 66); // 'B'
    screen.setScreenChar(3, 2, 90); // 'Z'
    screen.setScreenCellColor(0, 0, 0, 0); // slot 0 = black
    screen.setScreenCellColor(0, 0, 1, 1); // slot 1 = white
    screen.setScreenCellColor(3, 2, 1, 7); // slot 1 = yellow

    const csv = exportGraphicToCsv(screen);
    expect(csv).toContain('# Fatpixel; screen; Title Screen; 4x3; 1bpp; 1:1; Commodore 64; charset: MyCharset');
    expect(csv).toContain('# Characters');
    expect(csv).toContain('# Cell Colors Slot 0');
    expect(csv).toContain('# Cell Colors Slot 1');

    const imported = parseCsvToGraphic(csv);
    expect(imported.isScreen()).toBe(true);
    expect(imported.name).toBe('Title Screen');
    const info = imported.screenInfo();
    expect(info?.columns).toBe(4);
    expect(info?.rows).toBe(3);
    expect(info?.charsetId).toBe('MyCharset');
    expect(imported.getScreenChar(0, 0)).toBe(65);
    expect(imported.getScreenChar(1, 0)).toBe(66);
    expect(imported.getScreenChar(3, 2)).toBe(90);
    expect(imported.getScreenCellColor(0, 0, 0)).toBe(0);
    expect(imported.getScreenCellColor(0, 0, 1)).toBe(1);
    expect(imported.getScreenCellColor(3, 2, 1)).toBe(7);
  });

  it('exports and imports 5bpp, 6bpp, and 7bpp sprites via CSV', () => {
    for (const [bpp, depth, palId, palName, val] of [
      [5, 32, 'drean32', 'Drean32', 31],
      [6, 64, 'nes', 'NES', 63],
      [7, 128, 'vga', 'VGA', 127],
    ] as const) {
      const sprite = Graphic.newSprite(`S${bpp}`, 4, 2, depth, 'hires');
      sprite.palette = { kind: 'builtin', id: palId };
      sprite.set(0, 0, val);

      const csv = exportGraphicToCsv(sprite);
      expect(csv).toContain(`# Fatpixel; sprite; S${bpp}; 4x2; ${bpp}bpp; 1:1; ${palName}`);

      const imported = parseCsvToGraphic(csv);
      expect(imported.bpp).toBe(bpp);
      expect(imported.depth).toBe(depth);
      expect(imported.palette.id).toBe(palId);
      expect(imported.get(0, 0)).toBe(val);
    }
  });

  it('keeps slot colors when exporting and importing sprites, charsets and screens', () => {
    const slots = [6, 14, 1, 11];
    const sprite = Graphic.newSprite('S', 4, 1, 4);
    const charset = Graphic.newCharset('C', 8, 8, 2);
    charset.setBpp(2);
    const screen = Graphic.newScreen('Scr', 2, 2, 'C', 4);
    for (const g of [sprite, charset, screen]) {
      g.slots = [...slots];
      expect(parseCsvToGraphic(exportGraphicToCsv(g)).slots).toEqual(slots);
    }
  });

  it('keeps names containing header separators', () => {
    for (const name of ['a;b', '50% grey; dark', 'literal %3B and %25']) {
      const sprite = Graphic.newSprite(name, 2, 2);
      const screen = Graphic.newScreen(name, 2, 2, name);
      expect(parseCsvToGraphic(exportGraphicToCsv(sprite)).name).toBe(name);
      expect(parseCsvToGraphic(exportGraphicToCsv(screen)).screenInfo()?.charsetId).toBe(name);
    }
  });
});
