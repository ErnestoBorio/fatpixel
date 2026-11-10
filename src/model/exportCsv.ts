import type { Graphic } from './graphic';
import { BUILTIN_PALETTES, getBuiltinPalette } from './palette';

/**
 * Formats the standard FatPixel metadata header for CSV exports.
 * Format:
 * # Fatpixel; <kind>; <name>; <size>; <bpp>; <aspect_ratio>; <palette_name>
 *
 * Examples:
 * # Fatpixel; charset; PETSCII; 8x8; 1bpp; 1:1; Drean 64
 * # Fatpixel; sprite; Dragon; 24x21; 2bpp; 2:1; Commodore 64
 */
export function formatFatpixelCsvHeader(graphic: Graphic): string {
  let kind = 'sprite';
  let size = `${graphic.width}x${graphic.height}`;
  if (graphic.isCharset()) {
    kind = 'charset';
  } else if (graphic.isScreen()) {
    kind = 'screen';
    const sInfo = graphic.screenInfo();
    size = `${sInfo?.columns ?? 40}x${sInfo?.rows ?? 25}`;
  }
  const name = graphic.name;
  const bpp = `${graphic.bpp}bpp`;
  const aspect = graphic.pixelAspectRatio;

  let paletteName = 'Commodore 64';
  if (graphic.palette.kind === 'builtin') {
    const found =
      getBuiltinPalette(graphic.palette.id) ??
      BUILTIN_PALETTES.find((p) => p.id === graphic.palette.id);
    paletteName = found ? found.name : graphic.palette.id;
  } else {
    paletteName = 'Custom';
  }

  let header = `# Fatpixel; ${kind}; ${name}; ${size}; ${bpp}; ${aspect}; ${paletteName}`;
  if (graphic.isScreen()) {
    const sInfo = graphic.screenInfo();
    if (sInfo?.charsetId) {
      header += `; charset: ${sInfo.charsetId}`;
    }
  }
  return header;
}

/**
 * Exports a Graphic (Sprite, Charset, or Screen) to CSV string format.
 *
 * Includes the `# Fatpixel; ...` metadata header on the first line.
 * - For Sprites: Row-by-row across sprite width x height, 1 decimal slot index per pixel.
 * - For Charsets: Sequential ROM order (Char 0 row 0..ch-1, then Char 1 row 0..ch-1, ..., Char N).
 *   Each line contains `charWidth` (e.g. 8) decimal palette slot indices.
 * - For Screens:
 *   - Character matrix (columns x rows decimal char codes).
 *   - Per-cell color matrices for each color slot (0..depth-1).
 */
export function exportGraphicToCsv(graphic: Graphic): string {
  const header = formatFatpixelCsvHeader(graphic) + '\n';

  if (graphic.isScreen()) {
    const info = graphic.screenInfo();
    const cols = info ? info.columns : 40;
    const rows = info ? info.rows : 25;
    let csv = header;

    csv += '# Characters\n';
    for (let r = 0; r < rows; r++) {
      const rowVals: number[] = [];
      for (let c = 0; c < cols; c++) {
        rowVals.push(graphic.getScreenChar(c, r));
      }
      csv += rowVals.join(',') + '\n';
    }

    const depth = graphic.depth;
    for (let slot = 0; slot < depth; slot++) {
      csv += `# Cell Colors Slot ${slot}\n`;
      for (let r = 0; r < rows; r++) {
        const rowVals: number[] = [];
        for (let c = 0; c < cols; c++) {
          rowVals.push(graphic.getScreenCellColor(c, r, slot));
        }
        csv += rowVals.join(',') + '\n';
      }
    }
    return csv;
  }

  if (graphic.isCharset()) {
    const info = graphic.charsetInfo();
    const charCount = info ? info.charCount : 256;
    const cw = graphic.width;
    const ch = graphic.height;
    let csv = header;
    for (let c = 0; c < charCount; c++) {
      for (let ly = 0; ly < ch; ly++) {
        const row: number[] = [];
        for (let lx = 0; lx < cw; lx++) {
          row.push(graphic.getCharPixel(c, lx, ly) ?? 0);
        }
        csv += row.join(',') + '\n';
      }
    }
    return csv;
  }

  // Generic sprite: row by row across width and height
  const w = graphic.sheetWidth();
  const h = graphic.sheetHeight();
  let csv = header;
  for (let y = 0; y < h; y++) {
    const row: number[] = [];
    for (let x = 0; x < w; x++) {
      row.push(graphic.get(x, y) ?? 0);
    }
    csv += row.join(',') + '\n';
  }
  return csv;
}
