import { describe, it, expect } from 'vitest';
import { Graphic } from './graphic';
import { Project } from './project';
import { getBuiltinPalette } from './palette';
import { renderScreenPixels, slotColor } from './render';

const c64 = getBuiltinPalette('c64-pepto')!;
const colors = (g: Graphic) => Array.from(g.pixels, (v) => c64.colors.indexOf(slotColor(g, c64, v)));
const transparent = (g: Graphic) => Array.from(g.pixels, (v) => v === g.transparentSlot);

function slottedSprite(): Graphic {
  const g = Graphic.newSprite('s', 5, 1, 4);
  g.slots = [6, 14, 1, 11];
  g.pixels.set([1, 0, 2, 3, 0]);
  return g;
}

describe('changing bit depth', () => {
  it('keeps colors and transparency when the depth reaches the palette size, and back', () => {
    const g = slottedSprite();
    const before = colors(g);
    const beforeTransparent = transparent(g);

    g.setBpp(4, 16);
    expect(colors(g)).toEqual(before);
    expect(transparent(g)).toEqual(beforeTransparent);

    g.setBpp(2, 16);
    expect(colors(g)).toEqual(before);
    expect(g.slots).toEqual([6, 14, 1, 11]);
    expect(g.transparentSlot).toBe(0);
    expect(Array.from(g.pixels)).toEqual([1, 0, 2, 3, 0]);
  });

  it('puts colors painted at the higher depth into unused slots', () => {
    const g = slottedSprite();
    g.setBpp(4, 16);
    g.pixels[3] = 9; // Replaces the only pixel using color 11
    const before = colors(g);
    g.setBpp(2, 16);
    expect(colors(g)).toEqual(before);
    expect(g.slots).toEqual([6, 14, 1, 9]);
  });

  it('keeps every pixel in range when there are more colors than slots', () => {
    const g = Graphic.newSprite('s', 16, 1, 16);
    g.pixels.set(Array.from({ length: 16 }, (_, i) => i));
    for (const bpp of [3, 2, 1] as const) {
      const copy = g.clone();
      copy.setBpp(bpp, 16);
      expect(Math.max(...copy.pixels)).toBeLessThan(copy.depth);
      expect(copy.pixels[0]).toBe(0);
      expect(copy.slots.length).toBe(copy.depth);
    }
  });

  it('uses the background color for cleared, resized and rotated areas', () => {
    const g = slottedSprite();
    g.setBpp(4, 16);
    g.resize(6, 2);
    expect(colors(g).slice(5)).toEqual(Array(7).fill(6));
    g.rotate(true);
    expect(colors(g)).not.toContain(0);
    g.clear();
    expect(colors(g)).toEqual(Array(12).fill(6));
    expect(g.hasDrawnPixels()).toBe(false);
  });

  it('knows which charsets are used by screens', () => {
    const a = Graphic.newCharset('A');
    const b = Graphic.newCharset('B');
    const project = new Project('p', [a, b, Graphic.newScreen('s', 4, 4, 'B')]);
    expect(project.isCharsetInUse(a)).toBe(false);
    expect(project.isCharsetInUse(b)).toBe(true);
  });
});

describe('renderScreenPixels', () => {
  it('draws characters with their cell colors', () => {
    const charset = Graphic.newCharset('c', 8, 8, 256);
    charset.setCharPixel(65, 3, 2, 1);
    const screen = Graphic.newScreen('s', 3, 2, 'c');
    screen.setScreenChar(2, 1, 65);
    screen.setScreenCellColors(2, 1, [6, 14]);

    const { width, height, data } = renderScreenPixels(screen, charset, c64);
    expect([width, height]).toEqual([24, 16]);
    const at = (x: number, y: number) => Array.from(data.slice((y * width + x) * 4, (y * width + x) * 4 + 4));
    const rgba = (i: number) => [c64.colors[i].r, c64.colors[i].g, c64.colors[i].b, 255];
    expect(at(0, 0)).toEqual(rgba(0));
    expect(at(16, 8)).toEqual(rgba(6));
    expect(at(19, 10)).toEqual(rgba(14));
  });
});
