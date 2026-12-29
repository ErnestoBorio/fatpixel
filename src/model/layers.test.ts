import { describe, it, expect } from 'vitest';
import { Graphic } from './graphic';
import { Project } from './project';
import { getBuiltinPalette } from './palette';
import { slotColor } from './render';
import {
  convertClipboardPixels,
  copyFromGraphic,
  copyMergedFromGraphic,
  pasteToGraphic,
} from './clipboard';
import { exportGraphicToCsv } from './exportCsv';
import { exportGraphicBinary } from './exportBinary';
import { parseCsvToGraphic } from './importCsv';
import { createGraphicFromRgba } from './importPng';

const names = (g: Graphic) => g.layers.map((l) => l.name);

/** 3×1 sprite. Top: [2,0,0], Layer 1: [1,1,0]. Merged: [2,1,0]. Top is active. */
function twoLayers(): Graphic {
  const g = Graphic.newSprite('s', 3, 1, 4);
  g.set(0, 0, 1);
  g.set(1, 0, 1);
  g.addLayer();
  g.set(0, 0, 2);
  return g;
}

describe('sprite layers', () => {
  it('starts with a single visible layer named Layer 1', () => {
    const g = Graphic.newSprite('s');
    expect(names(g)).toEqual(['Layer 1']);
    expect(g.layers[0].visible).toBe(true);
  });

  it('gives imported PNGs and CSVs a single Layer 1 layer', () => {
    const png = createGraphicFromRgba('p', 1, 1, new Uint8ClampedArray([255, 0, 0, 255]));
    const csv = parseCsvToGraphic(exportGraphicToCsv(twoLayers()));
    expect(names(png)).toEqual(['Layer 1']);
    expect(names(csv)).toEqual(['Layer 1']);
  });

  it('adds layers above the active one and shows higher layers on top', () => {
    const g = twoLayers();
    expect(names(g)).toEqual(['Layer 2', 'Layer 1']);
    expect(g.activeLayer.name).toBe('Layer 2');
    expect([...g.mergedPixels()]).toEqual([2, 1, 0]);
    expect([0, 1, 2].map((x) => g.getMerged(x, 0))).toEqual([2, 1, 0]);

    g.moveLayer(0, 1);
    expect(names(g)).toEqual(['Layer 1', 'Layer 2']);
    expect(g.activeLayer.name).toBe('Layer 2');
    expect([...g.mergedPixels()]).toEqual([1, 1, 0]);
  });

  it('leaves hidden layers out of the merged image', () => {
    const g = twoLayers();
    g.layers[0].visible = false;
    expect([...g.mergedPixels()]).toEqual([1, 1, 0]);
    g.layers[1].visible = false;
    expect([...g.mergedPixels()]).toEqual([0, 0, 0]);
    expect(g.getMerged(0, 0)).toBe(0);
  });

  it('changes only the active layer when editing', () => {
    const edits: ((g: Graphic) => unknown)[] = [
      (g) => g.set(2, 0, 3),
      (g) => g.clear(),
      (g) => g.shiftPixels(1, 0),
      (g) => g.mirrorH(),
      (g) => g.rotate(false),
      (g) => pasteToGraphic(g, copyFromGraphic(twoLayers()), 0, { x: 1, y: 0 }),
    ];
    for (const edit of edits) {
      const g = twoLayers();
      const top = [...g.layers[0].pixels];
      edit(g);
      expect([...g.layers[1].pixels]).toEqual([1, 1, 0]);
      expect([...g.layers[0].pixels]).not.toEqual(top);
    }
  });

  it('resizes all layers', () => {
    const g = twoLayers();
    g.resize(2, 2);
    expect(g.layers.map((l) => [...l.pixels])).toEqual([[2, 0, 0, 0], [1, 1, 0, 0]]);
  });

  it('keeps the right layer active when deleting, and never deletes the last one', () => {
    const g = Graphic.newSprite('s', 1, 1);
    g.addLayer();
    g.addLayer();
    expect(names(g)).toEqual(['Layer 3', 'Layer 2', 'Layer 1']);
    g.activeLayerIndex = 1;
    g.deleteLayer(0);
    expect(g.activeLayer.name).toBe('Layer 2');
    g.activeLayerIndex = 1;
    g.deleteLayer(1);
    expect(g.activeLayer.name).toBe('Layer 2');
    expect(g.deleteLayer(0)).toBe(false);
    expect(names(g)).toEqual(['Layer 2']);
  });

  it('copies layers independently when cloning and duplicating', () => {
    const g = twoLayers();
    const copy = g.clone();
    copy.set(0, 0, 3);
    copy.layers[1].visible = false;
    expect(g.get(0, 0)).toBe(2);
    expect(g.layers[1].visible).toBe(true);

    g.duplicateLayer(1);
    expect(names(g)).toEqual(['Layer 2', 'Layer 1 copy', 'Layer 1']);
    g.set(0, 0, 3);
    expect(g.layers[2].pixels[0]).toBe(1);
  });
});

describe('colors across layers', () => {
  const c64 = getBuiltinPalette('c64-pepto') ?? getBuiltinPalette('drean16')!;
  const seen = (g: Graphic, palette = c64) =>
    Array.from(g.mergedPixels(), (v) => slotColor(g, palette, v));

  it('keeps what is seen when the bit depth goes up to direct colors and back', () => {
    const g = twoLayers();
    g.slots = [6, 1, 5, 7];
    const before = seen(g);
    g.setBpp(4, c64.colors.length);
    expect(seen(g)).toEqual(before);
    g.setBpp(2, c64.colors.length);
    expect(seen(g)).toEqual(before);
    g.setBpp(8);
    g.setBpp(2);
    expect(seen(g)).toEqual(before);
    expect(g.layers[0].pixels[1]).toBe(g.backgroundValue);
  });

  it('keeps black pixels of an opaque import solid once it has layers', () => {
    const vga = getBuiltinPalette('vga')!;
    const g = createGraphicFromRgba('p', 1, 1, new Uint8ClampedArray([0, 0, 0, 255]));
    expect(g.transparentSlot).toBeNull();
    g.addLayer(vga);
    g.set(0, 0, 4);
    g.moveLayer(0, 1);
    const shown = g.getMerged(0, 0)!;
    expect(shown).not.toBe(4);
    expect(vga.colors[shown]).toMatchObject({ r: 0, g: 0, b: 0 });
  });

  it('pastes solid 8 bpp black as solid, and see-through as see-through', () => {
    const vga = getBuiltinPalette('vga')!;
    const g = Graphic.newSprite('s', 2, 1, 256);
    g.palette = { kind: 'builtin', id: 'vga' };
    g.set(1, 0, 16);
    expect(vga.colors[16]).toEqual(vga.colors[0]);
    const item = copyFromGraphic(g, vga);
    expect([...convertClipboardPixels(item, g, vga)]).toEqual([0, 16]);
  });
});

describe('copying, exporting and saving layers', () => {
  it('copies the active layer, or all visible ones with copy merged', () => {
    const g = twoLayers();
    const palette = getBuiltinPalette('drean16')!;
    expect([...copyFromGraphic(g, palette).pixels]).toEqual([2, 0, 0]);
    expect([...copyMergedFromGraphic(g, palette).pixels]).toEqual([2, 1, 0]);
    const part = copyMergedFromGraphic(g, palette, { x: 1, y: 0, w: 2, h: 1 });
    expect([part.width, ...part.pixels]).toEqual([2, 1, 0]);
    g.layers[1].visible = false;
    expect([...copyMergedFromGraphic(g, palette).pixels]).toEqual([2, 0, 0]);
    expect(names(g)).toEqual(['Layer 2', 'Layer 1']);
  });

  it('exports CSV and binary as one merged image', () => {
    const g = twoLayers();
    expect(exportGraphicToCsv(g).trim().split('\n')[1]).toBe('2,1,0');
    expect([...exportGraphicBinary(g)]).toEqual([0b10010000]);
    g.layers[0].visible = false;
    expect(exportGraphicToCsv(g).trim().split('\n')[1]).toBe('1,1,0');
  });

  it('keeps layers in project files, at low and high bit depths', () => {
    for (const bpp of [2, 8] as const) {
      const g = twoLayers();
      g.setBpp(bpp);
      g.layers[1].visible = false;
      g.layers[1].name = 'Outline';
      const [loaded] = Project.fromJson(new Project('p', [g]).toJson()).graphics;
      expect(loaded.layers).toEqual(g.layers);
      expect(loaded.activeLayerIndex).toBe(0);
      expect(loaded.activeLayer.name).toBe('Layer 2');
    }
  });

  it('writes single-layer sprites in the original format, and reads it back', () => {
    const g = Graphic.newSprite('s', 2, 1);
    g.set(0, 0, 1);
    const json = g.toJson();
    expect(json.layers).toBeUndefined();
    expect(json.pixels).toBe('10');
    expect(names(Graphic.fromJson(json))).toEqual(['Layer 1']);
  });
});
