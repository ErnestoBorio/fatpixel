import {
  Graphic,
  depthFromBpp,
  type Bpp,
  type PixelAspectRatio,
  type PixelMode,
} from './graphic';
import { BUILTIN_PALETTES, DEFAULT_PALETTE_ID, getBuiltinPalette } from './palette';

export interface CsvImportOptions {
  name?: string;
  paletteId?: string;
  pixelAspectRatio?: PixelAspectRatio;
  bpp?: Bpp;
  slots?: number[];
}

export interface FatpixelCsvHeader {
  kind: 'charset' | 'sprite' | 'screen';
  name: string;
  width: number;
  height: number;
  bpp: Bpp;
  pixelAspectRatio: PixelAspectRatio;
  paletteId: string;
  charsetId?: string;
  slots?: number[];
}

function unescapeHeaderText(text: string): string {
  return text.replace(/%(3B|0A|0D|25)/gi, (match) => decodeURIComponent(match));
}

/**
 * Parses the `# Fatpixel; ...` metadata header line if present.
 * Format:
 * # Fatpixel; <kind>; <name>; <size>; <bpp>; <aspect_ratio>; <palette_name>[; charset: <charset_name>][; slots: <n,n,...>]
 */
export function parseFatpixelCsvHeader(line: string): FatpixelCsvHeader | null {
  const trimmed = line.trim();
  if (!trimmed.toLowerCase().startsWith('# fatpixel;')) {
    return null;
  }
  const parts = trimmed.substring(1).split(';').map((s) => s.trim());
  if (parts.length < 7) {
    return null;
  }

  const rawKind = parts[1].toLowerCase();
  const kind: 'charset' | 'sprite' | 'screen' =
    rawKind === 'screen' ? 'screen' : rawKind === 'charset' ? 'charset' : 'sprite';
  const name = unescapeHeaderText(parts[2]) || 'imported_graphic';

  const sizeParts = parts[3].toLowerCase().split('x');
  const width = parseInt(sizeParts[0], 10) || (kind === 'screen' ? 40 : 8);
  const height = parseInt(sizeParts[1], 10) || (kind === 'screen' ? 25 : width);

  const bppNum = parseInt(parts[4].replace(/bpp/i, ''), 10);
  const bpp: Bpp = ([1, 2, 3, 4, 5, 6, 7, 8].includes(bppNum) ? bppNum : 1) as Bpp;

  const pixelAspectRatio: PixelAspectRatio = parts[5].trim() === '2:1' ? '2:1' : '1:1';

  const palStr = parts[6].trim().toLowerCase();
  const foundPal =
    getBuiltinPalette(palStr) ??
    BUILTIN_PALETTES.find(
      (p) => p.name.toLowerCase() === palStr || p.id.toLowerCase() === palStr
    );
  const paletteId = foundPal ? foundPal.id : DEFAULT_PALETTE_ID;

  let charsetId: string | undefined;
  let slots: number[] | undefined;
  if (parts.length >= 8) {
    for (let i = 7; i < parts.length; i++) {
      const p = parts[i].trim();
      const pLower = p.toLowerCase();
      if (pLower.startsWith('charset:')) {
        charsetId = unescapeHeaderText(p.substring(8).trim());
      } else if (pLower.startsWith('slots:')) {
        const parsedSlots = p
          .substring(6)
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !isNaN(n));
        if (parsedSlots.length > 0) {
          slots = parsedSlots;
        }
      }
    }
  }

  return {
    kind,
    name,
    width,
    height,
    bpp,
    pixelAspectRatio,
    paletteId,
    charsetId,
    slots,
  };
}

/**
 * Parses a FatPixel CSV file into a Graphic (Sprite, Charset, or Screen).
 *
 * Strictly requires the standard FatPixel metadata header:
 * `# Fatpixel; <kind>; <name>; <size>; <bpp>; <aspect_ratio>; <palette_name>`
 */
export function parseCsvToGraphic(
  csvText: string,
  options?: CsvImportOptions
): Graphic {
  const allLines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (allLines.length === 0) {
    throw new Error('CSV content is empty');
  }

  // Look for # Fatpixel header in comment lines
  let header: FatpixelCsvHeader | null = null;
  for (const line of allLines) {
    if (line.startsWith('#')) {
      header = parseFatpixelCsvHeader(line);
      if (header) break;
    } else {
      break;
    }
  }

  if (!header) {
    throw new Error(
      "Unsupported CSV format: Missing required FatPixel header. Expected first line: '# Fatpixel; <kind>; <name>; <size>; <bpp>; <aspect_ratio>; <palette>'"
    );
  }

  const name = options?.name ?? header.name;
  const bpp = options?.bpp ?? header.bpp;
  const depth = depthFromBpp(bpp);
  const aspect = options?.pixelAspectRatio ?? header.pixelAspectRatio;
  const paletteId = options?.paletteId ?? header.paletteId;
  const slots = options?.slots ?? header.slots ?? Array.from({ length: depth }, (_, i) => i);

  if (header.kind === 'screen') {
    const cols = header.width;
    const rows = header.height;
    const pixelMode: PixelMode = aspect === '2:1' ? 'wide' : 'hires';
    const screen = Graphic.newScreen(name, cols, rows, header.charsetId, depth, pixelMode);
    screen.palette = { kind: 'builtin', id: paletteId };
    screen.pixelAspectRatio = aspect;
    screen.slots = slots;

    let currentSection: 'chars' | number = 'chars';
    let sectionRow = 0;

    for (const line of allLines) {
      if (line.toLowerCase().startsWith('# fatpixel;')) continue;
      if (line.startsWith('#')) {
        const lower = line.toLowerCase();
        if (lower.includes('characters')) {
          currentSection = 'chars';
          sectionRow = 0;
        } else {
          const match = lower.match(/cell colors slot (\d+)/);
          if (match) {
            currentSection = parseInt(match[1], 10);
            sectionRow = 0;
          }
        }
        continue;
      }

      const parts = line
        .split(',')
        .map((v) => v.trim())
        .filter((v) => v.length > 0);
      if (parts.length === 0) continue;
      const rowVals = parts.map((v) => {
        const n = parseInt(v, 10);
        return isNaN(n) ? 0 : Math.max(0, n);
      });

      if (currentSection === 'chars') {
        if (sectionRow < rows) {
          for (let c = 0; c < Math.min(cols, rowVals.length); c++) {
            screen.setScreenChar(c, sectionRow, rowVals[c]);
          }
          sectionRow++;
        }
      } else if (typeof currentSection === 'number') {
        const slot = currentSection;
        if (sectionRow < rows && slot < depth) {
          for (let c = 0; c < Math.min(cols, rowVals.length); c++) {
            screen.setScreenCellColor(c, sectionRow, slot, rowVals[c]);
          }
          sectionRow++;
        }
      }
    }

    return screen;
  }

  // Filter data lines (skipping comments)
  const dataLines = allLines.filter((l) => !l.startsWith('#'));
  if (dataLines.length === 0) {
    throw new Error('CSV contains no data rows');
  }

  const rawRows: number[][] = [];
  for (let i = 0; i < dataLines.length; i++) {
    const parts = dataLines[i]
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
    if (parts.length === 0) continue;
    const rowVals = parts.map((v) => {
      const n = parseInt(v, 10);
      return isNaN(n) ? 0 : Math.max(0, n);
    });
    rawRows.push(rowVals);
  }

  if (rawRows.length === 0 || rawRows[0].length === 0) {
    throw new Error('Invalid CSV: first row has 0 columns');
  }

  const numRows = rawRows.length;
  const numCols = rawRows[0].length;

  if (header.kind === 'charset') {
    const charWidth = header.width;
    const charHeight = header.height;
    const charCount = Math.max(1, Math.floor(numRows / charHeight));
    const columns = 16;
    const g = Graphic.newCharset(name, charWidth, charHeight, charCount, columns);
    g.bpp = bpp;
    g.depth = depth;
    g.pixelAspectRatio = aspect;
    g.palette = { kind: 'builtin', id: paletteId };
    g.slots = slots;

    for (let c = 0; c < charCount; c++) {
      for (let ly = 0; ly < charHeight; ly++) {
        const lineIdx = c * charHeight + ly;
        const row = rawRows[lineIdx] ?? [];
        for (let lx = 0; lx < charWidth; lx++) {
          const val = lx < row.length ? row[lx] : 0;
          g.setCharPixel(c, lx, ly, val);
        }
      }
    }
    return g;
  } else {
    // Sprite
    const width = header.width;
    const height = header.height;
    const pixelMode: PixelMode = aspect === '2:1' ? 'wide' : 'hires';
    const pixels = new Uint8Array(width * height);

    for (let y = 0; y < Math.min(height, numRows); y++) {
      const row = rawRows[y];
      for (let x = 0; x < Math.min(width, numCols); x++) {
        const v = x < row.length ? row[x] : 0;
        pixels[y * width + x] = Math.max(0, Math.min(255, v));
      }
    }

    return new Graphic(
      name,
      { kind: 'sprite' },
      width,
      height,
      depth,
      pixelMode,
      { kind: 'builtin', id: paletteId },
      slots,
      0,
      pixels
    );
  }
}

/**
 * Loads a File object as a Graphic (Sprite or Charset) from its CSV text content.
 */
export async function loadCsvGraphic(
  file: File,
  options?: CsvImportOptions
): Promise<Graphic> {
  const text = await file.text();
  const name = options?.name ?? file.name.replace(/\.[^/.]+$/, '');
  return parseCsvToGraphic(text, { ...options, name });
}

export const loadCsvAsSprite = loadCsvGraphic;
