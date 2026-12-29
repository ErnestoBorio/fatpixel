import type { Graphic } from './graphic';

/**
 * Exports the raw screen character codes as a contiguous Uint8Array (length = columns * rows).
 * Each byte is a character index (0..255).
 * Matches classic 8-bit Screen RAM (e.g. C64 $0400 1000 bytes).
 */
export function exportScreenCharsBinary(graphic: Graphic): Uint8Array {
  const info = graphic.screenInfo();
  if (!info || !graphic.screenChars) return new Uint8Array(0);
  const total = info.columns * info.rows;
  const out = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    out[i] = graphic.screenChars[i] & 0xff;
  }
  return out;
}

/**
 * Exports cell colors for a specific slot as a contiguous Uint8Array (length = columns * rows).
 * Slot 0 is background, slot 1 is foreground in 1bpp systems.
 * Matches classic Color RAM (e.g. C64 $D800 1000 nybbles/bytes).
 */
export function exportScreenColorsBinary(graphic: Graphic, slot = 1): Uint8Array {
  const info = graphic.screenInfo();
  if (!info || !graphic.screenColors) return new Uint8Array(0);
  const total = info.columns * info.rows;
  const depth = graphic.depth;
  const s = Math.max(0, Math.min(depth - 1, slot));
  const out = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    out[i] = graphic.screenColors[i * depth + s] ?? 0;
  }
  return out;
}

/**
 * Exports combined screen data:
 * - Block 0: Screen RAM (columns * rows bytes of character codes)
 * - Block 1..depth: Color RAM for each slot (columns * rows bytes per slot)
 * Total length = (1 + depth) * columns * rows bytes.
 */
export function exportScreenCombinedBinary(graphic: Graphic): Uint8Array {
  const info = graphic.screenInfo();
  if (!info || !graphic.screenChars || !graphic.screenColors) return new Uint8Array(0);
  const totalCells = info.columns * info.rows;
  const depth = graphic.depth;
  const out = new Uint8Array(totalCells * (1 + depth));

  // Screen RAM
  for (let i = 0; i < totalCells; i++) {
    out[i] = graphic.screenChars[i] & 0xff;
  }

  // Color RAM per slot
  for (let s = 0; s < depth; s++) {
    const offset = totalCells * (1 + s);
    for (let i = 0; i < totalCells; i++) {
      out[offset + i] = graphic.screenColors[i * depth + s] ?? 0;
    }
  }

  return out;
}

/**
 * Exports a Charset as standard packed binary font ROM:
 * For each character 0..charCount-1, and each row 0..charHeight-1,
 * pixels are packed MSB-first into bytes according to BPP:
 * - 1 bpp: 8 pixels per byte (2048 bytes for 256 8×8 chars)
 * - 2 bpp: 4 pixels per byte (4096 bytes for 256 8×8 chars)
 * - 3–4 bpp: 2 pixels per byte (8192 bytes for 256 8×8 chars)
 * - 5–8 bpp: 1 pixel per byte
 */
export function exportCharsetBinary(graphic: Graphic): Uint8Array {
  const info = graphic.charsetInfo();
  if (!info) return new Uint8Array(0);
  const charCount = info.charCount;
  const cw = graphic.width;
  const ch = graphic.height;
  const bpp = graphic.bpp;
  const mask = (1 << bpp) - 1;
  const pixelsPerByte = Math.max(1, Math.floor(8 / bpp));
  const bytesPerRow = Math.ceil(cw / pixelsPerByte);
  const bytesPerChar = bytesPerRow * ch;
  const out = new Uint8Array(charCount * bytesPerChar);

  let byteIdx = 0;
  for (let c = 0; c < charCount; c++) {
    for (let y = 0; y < ch; y++) {
      if (pixelsPerByte === 1) {
        for (let x = 0; x < cw; x++) {
          out[byteIdx++] = (graphic.getCharPixel(c, x, y) ?? 0) & mask;
        }
      } else {
        let currentByte = 0;
        let bitsFilled = 0;
        for (let x = 0; x < cw; x++) {
          const pixelVal = (graphic.getCharPixel(c, x, y) ?? 0) & mask;
          const shift = 8 - bitsFilled - bpp;
          currentByte |= pixelVal << shift;
          bitsFilled += bpp;
          if (bitsFilled + bpp > 8 || x === cw - 1) {
            out[byteIdx++] = currentByte;
            currentByte = 0;
            bitsFilled = 0;
          }
        }
      }
    }
  }
  return out;
}

/**
 * Exports a Sprite as packed binary, visible layers merged: row by row, packed MSB-first by BPP.
 */
export function exportSpriteBinary(graphic: Graphic): Uint8Array {
  const w = graphic.width;
  const h = graphic.height;
  const bpp = graphic.bpp;
  const mask = (1 << bpp) - 1;
  const pixelsPerByte = Math.max(1, Math.floor(8 / bpp));
  const bytesPerRow = Math.ceil(w / pixelsPerByte);
  const out = new Uint8Array(bytesPerRow * h);

  let byteIdx = 0;
  for (let y = 0; y < h; y++) {
    if (pixelsPerByte === 1) {
      for (let x = 0; x < w; x++) {
        out[byteIdx++] = (graphic.getMerged(x, y) ?? 0) & mask;
      }
    } else {
      let currentByte = 0;
      let bitsFilled = 0;
      for (let x = 0; x < w; x++) {
        const pixelVal = (graphic.getMerged(x, y) ?? 0) & mask;
        const shift = 8 - bitsFilled - bpp;
        currentByte |= pixelVal << shift;
        bitsFilled += bpp;
        if (bitsFilled + bpp > 8 || x === w - 1) {
          out[byteIdx++] = currentByte;
          currentByte = 0;
          bitsFilled = 0;
        }
      }
    }
  }
  return out;
}

/**
 * Exports raw binary for any graphic (Screen, Charset, or Sprite).
 */
export function exportGraphicBinary(graphic: Graphic): Uint8Array {
  if (graphic.isScreen()) {
    return exportScreenCombinedBinary(graphic);
  }
  if (graphic.isCharset()) {
    return exportCharsetBinary(graphic);
  }
  return exportSpriteBinary(graphic);
}
