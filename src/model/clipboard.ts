import type { Graphic, ColorDepth, PixelMode } from './graphic';
import { defaultPalette, type Palette, type Rgb } from './palette';
import { slotColor } from './render';

export interface ClipboardItem {
  width: number;
  height: number;
  depth: ColorDepth;
  pixelMode: PixelMode;
  pixels: Uint8Array;
  rgbColors?: Rgb[];
  transparentSlot?: number | null;
  isScreen?: boolean;
  screenChars?: Uint16Array;
  screenColors?: Uint8Array;
  charsetId?: string;
}

let memoryClipboard: ClipboardItem | null = null;

export function getMemoryClipboard(): ClipboardItem | null {
  return memoryClipboard
    ? {
        ...memoryClipboard,
        pixels: new Uint8Array(memoryClipboard.pixels),
        rgbColors: memoryClipboard.rgbColors ? [...memoryClipboard.rgbColors] : undefined,
        screenChars: memoryClipboard.screenChars ? new Uint16Array(memoryClipboard.screenChars) : undefined,
        screenColors: memoryClipboard.screenColors ? new Uint8Array(memoryClipboard.screenColors) : undefined,
      }
    : null;
}

export function setMemoryClipboard(item: ClipboardItem | null): void {
  memoryClipboard = item
    ? {
        ...item,
        pixels: new Uint8Array(item.pixels),
        rgbColors: item.rgbColors ? [...item.rgbColors] : undefined,
        screenChars: item.screenChars ? new Uint16Array(item.screenChars) : undefined,
        screenColors: item.screenColors ? new Uint8Array(item.screenColors) : undefined,
      }
    : null;
}

/**
 * Computes perceptual color distance between two RGB colors using Redmean approximation.
 */
export function colorDistance(c1: Rgb, c2: Rgb): number {
  const dr = c1.r - c2.r;
  const dg = c1.g - c2.g;
  const db = c1.b - c2.b;
  const rBar = (c1.r + c2.r) * 0.5;
  return (2 + rBar / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rBar) / 256) * db * db;
}

/**
 * Copies pixels from a graphic or an active rectangular selection into the clipboard.
 */
export function copyFromGraphic(
  graphic: Graphic,
  paletteOrCharIndex?: Palette | number,
  selection?: { x: number; y: number; w: number; h: number } | null,
  charIndex = 0
): ClipboardItem {
  let palette: Palette;
  let activeChar = 0;

  if (typeof paletteOrCharIndex === 'number') {
    activeChar = paletteOrCharIndex;
    palette = defaultPalette();
  } else if (paletteOrCharIndex && 'colors' in paletteOrCharIndex) {
    palette = paletteOrCharIndex;
    activeChar = charIndex;
  } else {
    palette = defaultPalette();
    activeChar = charIndex;
  }

  const startX = selection ? Math.max(0, selection.x) : 0;
  const startY = selection ? Math.max(0, selection.y) : 0;
  const maxW = Math.max(1, graphic.width - startX);
  const maxH = Math.max(1, graphic.height - startY);
  const w = selection ? Math.max(1, Math.min(selection.w, maxW)) : graphic.width;
  const h = selection ? Math.max(1, Math.min(selection.h, maxH)) : graphic.height;

  if (graphic.isScreen()) {
    const screenChars = new Uint16Array(w * h);
    const screenColors = new Uint8Array(w * h * graphic.depth);
    const pixels = new Uint8Array(w * h);
    const rgbColors: Rgb[] = new Array(w * h);

    for (let ly = 0; ly < h; ly++) {
      for (let lx = 0; lx < w; lx++) {
        const gx = startX + lx;
        const gy = startY + ly;
        const charCode = graphic.getScreenChar(gx, gy);
        const cellCols = graphic.getScreenCellColors(gx, gy);
        const idx = ly * w + lx;
        screenChars[idx] = charCode;
        const colOffset = idx * graphic.depth;
        for (let s = 0; s < graphic.depth; s++) {
          screenColors[colOffset + s] = cellCols[s] ?? (graphic.slots[s] ?? s);
        }
        pixels[idx] = charCode & 0xff;
        const repColorIdx = cellCols[1] ?? cellCols[0] ?? 0;
        rgbColors[idx] = palette.colors[repColorIdx] ?? { r: 255, g: 255, b: 255 };
      }
    }

    const item: ClipboardItem = {
      width: w,
      height: h,
      depth: graphic.depth,
      pixelMode: graphic.pixelMode,
      pixels,
      rgbColors,
      transparentSlot: graphic.transparentSlot,
      isScreen: true,
      screenChars,
      screenColors,
      charsetId: graphic.kind.kind === 'screen' ? graphic.kind.charsetId : undefined,
    };

    setMemoryClipboard(item);
    return item;
  }

  const pixels = new Uint8Array(w * h);
  const rgbColors: Rgb[] = new Array(w * h);

  for (let ly = 0; ly < h; ly++) {
    for (let lx = 0; lx < w; lx++) {
      const gx = startX + lx;
      const gy = startY + ly;
      let val: number | null = null;
      if (graphic.isCharset()) {
        val = graphic.getCharPixel(activeChar, gx, gy);
      } else {
        val = graphic.get(gx, gy);
      }
      const pixelVal = val ?? 0;
      const idx = ly * w + lx;
      pixels[idx] = pixelVal;
      rgbColors[idx] = slotColor(graphic, palette, pixelVal);
    }
  }

  const item: ClipboardItem = {
    width: w,
    height: h,
    depth: graphic.depth,
    pixelMode: graphic.pixelMode,
    pixels,
    rgbColors,
    transparentSlot: graphic.transparentSlot,
  };

  setMemoryClipboard(item);
  return item;
}

/** Copies like `copyFromGraphic`, but takes what is seen across all visible layers. */
export function copyMergedFromGraphic(
  graphic: Graphic,
  palette: Palette,
  selection?: { x: number; y: number; w: number; h: number } | null
): ClipboardItem {
  return copyFromGraphic(graphic.flattened(), palette, selection);
}

/**
 * Converts clipboard pixels to match target graphic's color depth and palette,
 * conserving the palette and BPP as best as possible using color quantization / down-sampling.
 */
export function convertClipboardPixels(
  item: ClipboardItem,
  targetGraphic: Graphic,
  targetPalette: Palette
): Uint8Array {
  const len = item.width * item.height;
  const result = new Uint8Array(len);

  // If both graphics have the same depth and both are slotted
  if (item.depth === targetGraphic.depth && (targetGraphic.depth === 2 || targetGraphic.depth === 4)) {
    for (let i = 0; i < len; i++) {
      result[i] = item.pixels[i] % targetGraphic.depth;
    }
    return result;
  }

  // Target is 1bpp (2 colors / monochrome)
  if (targetGraphic.depth === 2) {
    for (let i = 0; i < len; i++) {
      result[i] = item.pixels[i] === (item.transparentSlot ?? 0) ? 0 : 1;
    }
    return result;
  }

  // Target is 8bpp direct (256 colors)
  if (targetGraphic.depth === 256) {
    if (item.rgbColors && item.rgbColors.length === len) {
      const cache = new Map<number, number>();
      for (let i = 0; i < len; i++) {
        if (item.pixels[i] === item.transparentSlot) {
          result[i] = targetGraphic.backgroundValue;
          continue;
        }
        const rgb = item.rgbColors[i];
        const see = targetGraphic.transparentSlot;
        const same = item.depth === 256 ? targetPalette.colors[item.pixels[i]] : undefined;
        if (same && item.pixels[i] !== see && colorDistance(rgb, same) === 0) {
          result[i] = item.pixels[i];
          continue;
        }
        const key = (rgb.r << 16) | (rgb.g << 8) | rgb.b;
        let mapped = cache.get(key);
        if (mapped === undefined) {
          let bestDist = Infinity;
          let bestIdx = 0;
          for (let p = 0; p < targetPalette.colors.length; p++) {
            if (p === see) continue; // Solid pixels must not become see-through
            const d = colorDistance(rgb, targetPalette.colors[p]);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = p;
              if (d === 0) break;
            }
          }
          mapped = bestIdx;
          cache.set(key, mapped);
        }
        result[i] = mapped;
      }
    } else {
      for (let i = 0; i < len; i++) {
        result[i] = item.pixels[i];
      }
    }
    return result;
  }

  // Target is 2bpp..7bpp (4..128 colors, slotted or direct):
  // Map each pixel to the closest available slot color in target graphic using perceptual color distance
  const slotCount = targetGraphic.depth;
  const slotRgbs: Rgb[] = [];
  for (let s = 0; s < slotCount; s++) {
    slotRgbs.push(slotColor(targetGraphic, targetPalette, s));
  }

  if (item.rgbColors && item.rgbColors.length === len) {
    for (let i = 0; i < len; i++) {
      if (item.pixels[i] === (item.transparentSlot ?? 0)) {
        result[i] = targetGraphic.transparentSlot ?? 0;
        continue;
      }
      const rgb = item.rgbColors[i];
      const same = slotRgbs[item.pixels[i]];
      if (item.depth === targetGraphic.depth && same && colorDistance(rgb, same) === 0) {
        result[i] = item.pixels[i];
        continue;
      }
      let bestSlot = 1;
      let bestDist = Infinity;
      for (let s = 0; s < slotCount; s++) {
        const d = colorDistance(rgb, slotRgbs[s]);
        if (d < bestDist) {
          bestDist = d;
          bestSlot = s;
          if (d === 0) break;
        }
      }
      result[i] = bestSlot;
    }
  } else {
    for (let i = 0; i < len; i++) {
      result[i] = item.pixels[i] % targetGraphic.depth;
    }
  }

  return result;
}

export function pasteToGraphic(
  graphic: Graphic,
  item: ClipboardItem,
  charIndex = 0,
  targetPos?: { x: number; y: number } | null,
  palette?: Palette
): { pastedW: number; pastedH: number } {
  const targetW = graphic.width;
  const targetH = graphic.height;

  const startX = targetPos ? Math.max(0, targetPos.x) : 0;
  const startY = targetPos ? Math.max(0, targetPos.y) : 0;

  if (startX >= targetW || startY >= targetH) {
    return { pastedW: 0, pastedH: 0 };
  }

  const pastedW = Math.min(item.width, targetW - startX);
  const pastedH = Math.min(item.height, targetH - startY);

  if (graphic.isScreen()) {
    for (let ly = 0; ly < pastedH; ly++) {
      for (let lx = 0; lx < pastedW; lx++) {
        const destX = startX + lx;
        const destY = startY + ly;
        const srcIdx = ly * item.width + lx;
        if (item.isScreen && item.screenChars && item.screenColors) {
          const charCode = item.screenChars[srcIdx];
          const cellCols: number[] = [];
          const srcColOffset = srcIdx * item.depth;
          for (let s = 0; s < graphic.depth; s++) {
            const srcCol = item.screenColors[srcColOffset + (s % item.depth)];
            cellCols.push(srcCol);
          }
          graphic.setScreenChar(destX, destY, charCode);
          graphic.setScreenCellColors(destX, destY, cellCols);
        } else {
          const charCode = item.pixels[srcIdx];
          graphic.setScreenChar(destX, destY, charCode);
        }
      }
    }
    return { pastedW, pastedH };
  }

  const convertedPixels = convertClipboardPixels(item, graphic, palette ?? defaultPalette());

  for (let ly = 0; ly < pastedH; ly++) {
    for (let lx = 0; lx < pastedW; lx++) {
      const destVal = convertedPixels[ly * item.width + lx];
      const destX = startX + lx;
      const destY = startY + ly;

      if (graphic.isCharset()) {
        graphic.setCharPixel(charIndex, destX, destY, destVal);
      } else {
        graphic.set(destX, destY, destVal);
      }
    }
  }

  return { pastedW, pastedH };
}
