import { DEFAULT_PALETTE_ID, type Palette, type PaletteRef } from './palette';

export type ColorDepth = 2 | 4 | 8 | 16 | 32 | 64 | 128 | 256;

export type Bpp = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type PixelAspectRatio = '1:1' | '2:1';

export type PixelMode = 'hires' | 'wide';

export function depthFromBpp(bpp: Bpp): ColorDepth {
  switch (bpp) {
    case 1:
      return 2;
    case 2:
      return 4;
    case 3:
      return 8;
    case 4:
      return 16;
    case 5:
      return 32;
    case 6:
      return 64;
    case 7:
      return 128;
    case 8:
      return 256;
    default:
      return 2;
  }
}

export function bppFromDepth(depth: number): Bpp {
  switch (depth) {
    case 2:
      return 1;
    case 4:
      return 2;
    case 8:
      return 3;
    case 16:
      return 4;
    case 32:
      return 5;
    case 64:
      return 6;
    case 128:
      return 7;
    case 256:
      return 8;
    default:
      return 1;
  }
}

export function pixelModeAspect(mode: PixelMode | PixelAspectRatio): number {
  return mode === 'wide' || mode === '2:1' ? 2.0 : 1.0;
}

export type GraphicKind =
  | { kind: 'sprite' }
  | {
      kind: 'charset';
      charWidth: number;
      charHeight: number;
      charCount: number;
      columns: number;
    }
  | {
      kind: 'screen';
      columns: number;
      rows: number;
      charsetId?: string;
    };

/** Any of the arrays that hold the contents of a graphic. */
export type PixelBuffer = Uint8Array | Uint16Array;

export interface TracingImage {
  dataUrl: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
  naturalWidth: number;
  naturalHeight: number;
}

/** One sheet of a sprite's pixels. Background pixels are see-through. */
export interface Layer {
  name: string;
  visible: boolean;
  pixels: Uint8Array;
}

export const DEFAULT_LAYER_NAME = 'Layer 1';

export interface LayerJson {
  name: string;
  visible: boolean;
  pixels: string;
}

export interface GraphicJson {
  name: string;
  kind: 'sprite' | 'charset' | 'screen';
  width: number;
  height: number;
  char_width?: number;
  char_height?: number;
  char_count?: number;
  columns?: number;
  screen_columns?: number;
  screen_rows?: number;
  charset_id?: string;
  depth: number;
  bpp?: number;
  pixel_mode: 'hires' | 'wide';
  pixel_aspect?: '1:1' | '2:1';
  palette: string;
  slots: number[];
  transparent_slot: number | null;
  pixels: string | string[] | number[];
  screen_chars?: number[];
  screen_colors?: number[];
  zoom_index?: number;
  tracing_image?: TracingImage;
  /** Top layer first. Only written when a sprite has more than its default layer. */
  layers?: LayerJson[];
  active_layer?: number;
}

function pixelsToHex(pixels: Uint8Array, digits: 1 | 2): string {
  return Array.from(pixels, (p) => p.toString(16).padStart(digits, '0')).join('');
}

function readHexPixels(hex: string, twoDigits: boolean, target: Uint8Array): void {
  const step = twoDigits && hex.length === target.length * 2 ? 2 : 1;
  for (let i = 0; i < target.length && i * step < hex.length; i++) {
    target[i] = parseInt(hex.slice(i * step, (i + 1) * step), 16) || 0;
  }
}

export class Graphic {
  name: string;
  kind: GraphicKind;
  width: number;
  height: number;
  depth: ColorDepth;
  pixelMode: PixelMode;
  palette: PaletteRef;
  slots: number[];
  transparentSlot: number | null;
  /** Top layer first. Never empty. Charsets and screens always have exactly one. */
  layers: Layer[];
  activeLayerIndex = 0;
  screenChars?: Uint16Array;
  screenColors?: Uint8Array;
  zoomIndex?: number;
  tracingImage?: TracingImage | null;

  constructor(
    name: string,
    kind: GraphicKind,
    width: number,
    height: number,
    depth: ColorDepth,
    pixelMode: PixelMode,
    palette: PaletteRef,
    slots: number[],
    transparentSlot: number | null,
    pixels?: Uint8Array,
    screenChars?: Uint16Array,
    screenColors?: Uint8Array
  ) {
    this.name = name;
    this.kind = kind;
    this.width = width;
    this.height = height;
    this.depth = depth;
    this.pixelMode = pixelMode;
    this.palette = palette;
    this.slots = slots;
    this.transparentSlot = transparentSlot;

    if (kind.kind === 'screen') {
      this.layers = [{ name: DEFAULT_LAYER_NAME, visible: true, pixels: pixels ?? new Uint8Array(0) }];
      const totalCells = kind.columns * kind.rows;
      if (screenChars) {
        this.screenChars = screenChars;
      } else {
        this.screenChars = new Uint16Array(totalCells);
        this.screenChars.fill(32); // Default to ASCII 32 (space)
      }

      if (screenColors) {
        this.screenColors = screenColors;
      } else {
        this.screenColors = new Uint8Array(totalCells * depth);
        for (let i = 0; i < totalCells; i++) {
          for (let s = 0; s < depth; s++) {
            this.screenColors[i * depth + s] = slots[s] ?? s;
          }
        }
      }
    } else {
      const totalPixels =
        kind.kind === 'charset'
          ? kind.columns * width * Math.ceil(kind.charCount / kind.columns) * height
          : width * height;

      this.layers = [
        { name: DEFAULT_LAYER_NAME, visible: true, pixels: pixels ?? new Uint8Array(totalPixels) },
      ];
    }
  }

  get activeLayer(): Layer {
    return this.layers[this.activeLayerIndex] ?? this.layers[0];
  }

  /** Pixels of the active layer, which is the one that drawing and editing change. */
  get pixels(): Uint8Array {
    return this.activeLayer.pixels;
  }

  set pixels(pixels: Uint8Array) {
    this.activeLayer.pixels = pixels;
  }

  /**
   * All visible layers combined into one image, higher layers covering lower ones.
   * Pass `activePixels` to preview the result of replacing the active layer's pixels.
   */
  mergedPixels(activePixels: Uint8Array = this.pixels): Uint8Array {
    const active = this.activeLayer;
    const visible = this.layers
      .filter((layer) => layer.visible)
      .map((layer) => (layer === active ? activePixels : layer.pixels));
    if (visible.length === 1) return visible[0];

    const bg = this.backgroundValue;
    const merged = new Uint8Array(active.pixels.length).fill(bg);
    for (const pixels of visible.reverse()) {
      for (let i = 0; i < merged.length; i++) {
        if (pixels[i] !== bg) merged[i] = pixels[i];
      }
    }
    return merged;
  }

  /** The pixel value seen at a position, taking all visible layers into account. */
  getMerged(x: number, y: number): number | null {
    if (!this.inBounds(x, y)) return null;
    const idx = y * this.sheetWidth() + x;
    const bg = this.backgroundValue;
    const top = this.layers.find((layer) => layer.visible && layer.pixels[idx] !== bg);
    return top ? top.pixels[idx] : bg;
  }

  /** A copy with all visible layers merged into a single one. */
  flattened(): Graphic {
    const copy = this.clone((buffer) => buffer);
    copy.layers = [
      { name: DEFAULT_LAYER_NAME, visible: true, pixels: new Uint8Array(this.mergedPixels()) },
    ];
    copy.activeLayerIndex = 0;
    return copy;
  }

  private uniqueLayerName(): string {
    const names = new Set(this.layers.map((layer) => layer.name));
    let n = this.layers.length + 1;
    while (names.has(`Layer ${n}`)) n++;
    return `Layer ${n}`;
  }

  /**
   * Fully opaque images can use the background value as a real color. Before stacking layers,
   * moves those pixels to another palette entry with the same color, so they stay opaque.
   */
  private freeBackgroundValue(palette?: Palette): void {
    if (this.transparentSlot !== null || this.depth !== 256 || !palette) return;
    const bg = this.backgroundValue;
    const color = palette.colors[bg];
    const twin = palette.colors.findIndex(
      (c, i) => i !== bg && c.r === color.r && c.g === color.g && c.b === color.b
    );
    if (twin < 0) return;
    this.mapAllPixels((v) => (v === bg ? twin : v));
    this.transparentSlot = bg;
  }

  /** Adds an empty layer above the active one and makes it active. */
  addLayer(palette?: Palette): boolean {
    if (!this.isSprite()) return false;
    this.freeBackgroundValue(palette);
    const pixels = new Uint8Array(this.width * this.height).fill(this.backgroundValue);
    this.layers.splice(this.activeLayerIndex, 0, {
      name: this.uniqueLayerName(),
      visible: true,
      pixels,
    });
    return true;
  }

  /** Copies a layer to just above itself and makes the copy active. */
  duplicateLayer(index: number, palette?: Palette): boolean {
    const source = this.layers[index];
    if (!this.isSprite() || !source) return false;
    this.freeBackgroundValue(palette);
    this.layers.splice(index, 0, {
      ...source,
      name: `${source.name} copy`,
      pixels: new Uint8Array(source.pixels),
    });
    this.activeLayerIndex = index;
    return true;
  }

  /** Deletes a layer. A sprite always keeps at least one. */
  deleteLayer(index: number): boolean {
    if (this.layers.length <= 1 || !this.layers[index]) return false;
    this.layers.splice(index, 1);
    if (index < this.activeLayerIndex || this.activeLayerIndex >= this.layers.length) {
      this.activeLayerIndex--;
    }
    return true;
  }

  /** Moves a layer, keeping the same layer active. */
  moveLayer(from: number, to: number): boolean {
    if (from === to || !this.layers[from] || !this.layers[to]) return false;
    const active = this.activeLayer;
    const [moved] = this.layers.splice(from, 1);
    this.layers.splice(to, 0, moved);
    this.activeLayerIndex = this.layers.indexOf(active);
    return true;
  }

  /** The value that must stay see-through when pixel values are converted, if any. */
  private get seeThroughValue(): number | null {
    return this.transparentSlot ?? (this.layers.length > 1 ? this.backgroundValue : null);
  }

  private mapAllPixels(convert: (value: number) => number): void {
    for (const { pixels } of this.layers) {
      for (let i = 0; i < pixels.length; i++) {
        pixels[i] = convert(pixels[i]);
      }
    }
  }

  static newSprite(
    name: string,
    width = 24,
    height = 21,
    depth: ColorDepth = 2,
    pixelMode: PixelMode = 'hires'
  ): Graphic {
    const slots = Array.from({ length: depth }, (_, i) => i);
    return new Graphic(
      name,
      { kind: 'sprite' },
      width,
      height,
      depth,
      pixelMode,
      { kind: 'builtin', id: DEFAULT_PALETTE_ID },
      slots,
      0
    );
  }

  static newScreen(
    name: string,
    columns = 40,
    rows = 25,
    charsetId?: string,
    depth: ColorDepth = 2,
    pixelMode: PixelMode = 'hires'
  ): Graphic {
    const slots = Array.from({ length: depth }, (_, i) => i);
    return new Graphic(
      name,
      { kind: 'screen', columns, rows, charsetId },
      columns,
      rows,
      depth,
      pixelMode,
      { kind: 'builtin', id: DEFAULT_PALETTE_ID },
      slots,
      null
    );
  }

  static newCharset(
    name: string,
    charWidth = 8,
    charHeight = 8,
    charCount = 256,
    columns = 16
  ): Graphic {
    return new Graphic(
      name,
      { kind: 'charset', charWidth, charHeight, charCount, columns },
      charWidth,
      charHeight,
      2,
      'hires',
      { kind: 'builtin', id: DEFAULT_PALETTE_ID },
      [0, 1],
      null
    );
  }

  isSprite(): boolean {
    return this.kind.kind === 'sprite';
  }

  isCharset(): boolean {
    return this.kind.kind === 'charset';
  }

  isScreen(): boolean {
    return this.kind.kind === 'screen';
  }

  screenInfo(): { columns: number; rows: number; charsetId?: string } | null {
    if (this.kind.kind === 'screen') {
      return {
        columns: this.kind.columns,
        rows: this.kind.rows,
        charsetId: this.kind.charsetId,
      };
    }
    return null;
  }

  getScreenChar(col: number, row: number): number {
    if (!this.isScreen() || !this.screenChars || this.kind.kind !== 'screen') return 0;
    if (col < 0 || col >= this.kind.columns || row < 0 || row >= this.kind.rows) return 0;
    return this.screenChars[row * this.kind.columns + col];
  }

  setScreenChar(col: number, row: number, charIndex: number): boolean {
    if (!this.isScreen() || !this.screenChars || this.kind.kind !== 'screen') return false;
    if (col < 0 || col >= this.kind.columns || row < 0 || row >= this.kind.rows) return false;
    const idx = row * this.kind.columns + col;
    const changed = this.screenChars[idx] !== charIndex;
    this.screenChars[idx] = charIndex;
    return changed;
  }

  getScreenCellColors(col: number, row: number): number[] {
    if (!this.isScreen() || !this.screenColors || this.kind.kind !== 'screen') {
      return Array.from({ length: this.depth }, (_, i) => this.slots[i] ?? i);
    }
    if (col < 0 || col >= this.kind.columns || row < 0 || row >= this.kind.rows) {
      return Array.from({ length: this.depth }, (_, i) => this.slots[i] ?? i);
    }
    const offset = (row * this.kind.columns + col) * this.depth;
    const colors: number[] = [];
    for (let s = 0; s < this.depth; s++) {
      colors.push(this.screenColors[offset + s]);
    }
    return colors;
  }

  setScreenCellColors(col: number, row: number, colors: number[]): boolean {
    if (!this.isScreen() || !this.screenColors || this.kind.kind !== 'screen') return false;
    if (col < 0 || col >= this.kind.columns || row < 0 || row >= this.kind.rows) return false;
    const offset = (row * this.kind.columns + col) * this.depth;
    let changed = false;
    for (let s = 0; s < this.depth; s++) {
      const val = colors[s] !== undefined ? colors[s] : (this.slots[s] ?? s);
      if (this.screenColors[offset + s] !== val) {
        this.screenColors[offset + s] = val;
        changed = true;
      }
    }
    return changed;
  }

  getScreenCellColor(col: number, row: number, slot: number): number {
    if (!this.isScreen() || !this.screenColors || this.kind.kind !== 'screen') {
      return this.slots[slot] ?? slot;
    }
    if (col < 0 || col >= this.kind.columns || row < 0 || row >= this.kind.rows || slot < 0 || slot >= this.depth) {
      return this.slots[slot] ?? slot;
    }
    return this.screenColors[(row * this.kind.columns + col) * this.depth + slot];
  }

  setScreenCellColor(col: number, row: number, slot: number, colorIdx: number): boolean {
    if (!this.isScreen() || !this.screenColors || this.kind.kind !== 'screen') return false;
    if (col < 0 || col >= this.kind.columns || row < 0 || row >= this.kind.rows || slot < 0 || slot >= this.depth) return false;
    const idx = (row * this.kind.columns + col) * this.depth + slot;
    const changed = this.screenColors[idx] !== colorIdx;
    this.screenColors[idx] = colorIdx;
    return changed;
  }

  clearScreen(charIndex = 32, defaultColors?: number[]): void {
    if (!this.isScreen() || !this.screenChars || !this.screenColors || this.kind.kind !== 'screen') return;
    this.screenChars.fill(charIndex);
    const colors = defaultColors ?? this.slots;
    const totalCells = this.kind.columns * this.kind.rows;
    for (let i = 0; i < totalCells; i++) {
      for (let s = 0; s < this.depth; s++) {
        this.screenColors[i * this.depth + s] = colors[s] ?? s;
      }
    }
  }

  resizeScreen(newCols: number, newRows: number): void {
    if (!this.isScreen() || this.kind.kind !== 'screen') return;
    if (newCols <= 0 || newRows <= 0) return;
    const oldCols = this.kind.columns;
    const oldRows = this.kind.rows;
    if (newCols === oldCols && newRows === oldRows) return;

    const newChars = new Uint16Array(newCols * newRows);
    newChars.fill(32);
    const newColors = new Uint8Array(newCols * newRows * this.depth);
    for (let i = 0; i < newCols * newRows; i++) {
      for (let s = 0; s < this.depth; s++) {
        newColors[i * this.depth + s] = this.slots[s] ?? s;
      }
    }

    const copyCols = Math.min(oldCols, newCols);
    const copyRows = Math.min(oldRows, newRows);

    for (let r = 0; r < copyRows; r++) {
      for (let c = 0; c < copyCols; c++) {
        const oldCellIdx = r * oldCols + c;
        const newCellIdx = r * newCols + c;
        if (this.screenChars) {
          newChars[newCellIdx] = this.screenChars[oldCellIdx];
        }
        if (this.screenColors) {
          for (let s = 0; s < this.depth; s++) {
            newColors[newCellIdx * this.depth + s] = this.screenColors[oldCellIdx * this.depth + s];
          }
        }
      }
    }

    this.screenChars = newChars;
    this.screenColors = newColors;
    this.kind.columns = newCols;
    this.kind.rows = newRows;
    this.width = newCols;
    this.height = newRows;
  }

  get bpp(): Bpp {
    return bppFromDepth(this.depth);
  }

  set bpp(val: Bpp) {
    this.setBpp(val);
  }

  get pixelAspectRatio(): PixelAspectRatio {
    return this.pixelMode === 'wide' ? '2:1' : '1:1';
  }

  set pixelAspectRatio(val: PixelAspectRatio) {
    this.setPixelAspectRatio(val);
  }

  setPixelAspectRatio(aspect: PixelAspectRatio): void {
    this.pixelMode = aspect === '2:1' ? 'wide' : 'hires';
  }

  sheetWidth(): number {
    if (this.kind.kind === 'charset') {
      return this.kind.columns * this.width;
    }
    return this.width;
  }

  sheetHeight(): number {
    if (this.kind.kind === 'charset') {
      const rows = Math.ceil(this.kind.charCount / this.kind.columns);
      return rows * this.height;
    }
    return this.height;
  }

  charsetInfo(): { charWidth: number; charHeight: number; charCount: number; columns: number } | null {
    if (this.kind.kind === 'charset') {
      return {
        charWidth: this.width,
        charHeight: this.height,
        charCount: this.kind.charCount,
        columns: this.kind.columns,
      };
    }
    return null;
  }

  inBounds(x: number, y: number): boolean {
    const w = this.sheetWidth();
    const h = this.sheetHeight();
    return x >= 0 && y >= 0 && x < w && y < h;
  }

  get(x: number, y: number): number | null {
    if (!this.inBounds(x, y)) return null;
    return this.pixels[y * this.sheetWidth() + x];
  }

  set(x: number, y: number, value: number): boolean {
    if (!this.inBounds(x, y)) return false;
    const stride = this.sheetWidth();
    const idx = y * stride + x;
    const changed = this.pixels[idx] !== value;
    this.pixels[idx] = value;
    return changed;
  }

  /** Pixel value that counts as background: the transparent value if there is one, otherwise 0. */
  get backgroundValue(): number {
    return this.transparentSlot ?? 0;
  }

  clonePixels(): Uint8Array {
    return new Uint8Array(this.pixels);
  }

  replacePixels(newPixels: Uint8Array): void {
    const expected = this.sheetWidth() * this.sheetHeight();
    if (newPixels.length !== expected) {
      throw new Error('Pixel size mismatch');
    }
    this.pixels = new Uint8Array(newPixels);
  }

  hasDrawnPixelsOutside(newWidth: number, newHeight: number): boolean {
    if (this.isCharset() || this.isScreen()) return false;
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (x >= newWidth || y >= newHeight) {
          const idx = y * this.width + x;
          if (this.layers.some((layer) => layer.pixels[idx] !== this.backgroundValue)) {
            return true;
          }
        }
      }
    }
    return false;
  }

  resize(newWidth: number, newHeight: number): void {
    if (this.isCharset()) {
      this.resizeCharset(newWidth, newHeight);
      return;
    }
    if (this.isScreen()) {
      this.resizeScreen(newWidth, newHeight);
      return;
    }
    if (newWidth <= 0 || newHeight <= 0 || (newWidth === this.width && newHeight === this.height)) {
      return;
    }
    const copyW = Math.min(this.width, newWidth);
    const copyH = Math.min(this.height, newHeight);
    for (const layer of this.layers) {
      const newPixels = new Uint8Array(newWidth * newHeight).fill(this.backgroundValue);
      for (let y = 0; y < copyH; y++) {
        for (let x = 0; x < copyW; x++) {
          newPixels[y * newWidth + x] = layer.pixels[y * this.width + x];
        }
      }
      layer.pixels = newPixels;
    }
    this.width = newWidth;
    this.height = newHeight;
  }

  resizeCharset(newCharWidth: number, newCharHeight: number): void {
    if (!this.isCharset() || this.kind.kind !== 'charset') return;
    if (newCharWidth <= 0 || newCharHeight <= 0) return;
    if (newCharWidth === this.width && newCharHeight === this.height) return;

    const { charCount, columns } = this.kind;
    const rows = Math.ceil(charCount / columns);
    const oldW = this.width;
    const oldH = this.height;
    const oldSheetW = columns * oldW;
    const newSheetW = columns * newCharWidth;
    const newSheetH = rows * newCharHeight;

    const newPixels = new Uint8Array(newSheetW * newSheetH);
    const copyW = Math.min(oldW, newCharWidth);
    const copyH = Math.min(oldH, newCharHeight);

    for (let c = 0; c < charCount; c++) {
      const col = c % columns;
      const row = Math.floor(c / columns);
      const oldOrigX = col * oldW;
      const oldOrigY = row * oldH;
      const newOrigX = col * newCharWidth;
      const newOrigY = row * newCharHeight;

      for (let ly = 0; ly < copyH; ly++) {
        for (let lx = 0; lx < copyW; lx++) {
          newPixels[(newOrigY + ly) * newSheetW + (newOrigX + lx)] =
            this.pixels[(oldOrigY + ly) * oldSheetW + (oldOrigX + lx)];
        }
      }
    }

    this.width = newCharWidth;
    this.height = newCharHeight;
    this.kind.charWidth = newCharWidth;
    this.kind.charHeight = newCharHeight;
    this.pixels = newPixels;
  }

  clear(): boolean {
    if (this.isScreen()) {
      this.clearScreen();
      return true;
    }
    const bg = this.backgroundValue;
    let changed = false;
    for (let i = 0; i < this.pixels.length; i++) {
      if (this.pixels[i] !== bg) {
        this.pixels[i] = bg;
        changed = true;
      }
    }
    return changed;
  }

  invert(): boolean {
    if (this.depth !== 2) return false;
    for (let i = 0; i < this.pixels.length; i++) {
      this.pixels[i] = this.pixels[i] === 0 ? 1 : 0;
    }
    return true;
  }

  getCharOrigin(charIndex: number): { x: number; y: number } | null {
    const info = this.charsetInfo();
    if (!info) return null;
    if (charIndex < 0 || charIndex >= info.charCount) return null;
    const col = charIndex % info.columns;
    const row = Math.floor(charIndex / info.columns);
    return {
      x: col * this.width,
      y: row * this.height,
    };
  }

  getCharPixel(charIndex: number, lx: number, ly: number): number | null {
    const orig = this.getCharOrigin(charIndex);
    const info = this.charsetInfo();
    if (!orig || !info) return null;
    if (lx < 0 || lx >= this.width || ly < 0 || ly >= this.height) return null;
    return this.get(orig.x + lx, orig.y + ly);
  }

  setCharPixel(charIndex: number, lx: number, ly: number, value: number): boolean {
    const orig = this.getCharOrigin(charIndex);
    const info = this.charsetInfo();
    if (!orig || !info) return false;
    if (lx < 0 || lx >= this.width || ly < 0 || ly >= this.height) return false;
    return this.set(orig.x + lx, orig.y + ly, value);
  }

  clearChar(charIndex: number): boolean {
    const orig = this.getCharOrigin(charIndex);
    const info = this.charsetInfo();
    if (!orig || !info) return false;
    let changed = false;
    for (let ly = 0; ly < this.height; ly++) {
      for (let lx = 0; lx < this.width; lx++) {
        if (this.set(orig.x + lx, orig.y + ly, 0)) {
          changed = true;
        }
      }
    }
    return changed;
  }

  invertChar(charIndex: number): boolean {
    if (this.depth !== 2) return false;
    const orig = this.getCharOrigin(charIndex);
    const info = this.charsetInfo();
    if (!orig || !info) return false;
    let changed = false;
    for (let ly = 0; ly < this.height; ly++) {
      for (let lx = 0; lx < this.width; lx++) {
        const cur = this.get(orig.x + lx, orig.y + ly) ?? 0;
        const next = cur === 0 ? 1 : 0;
        if (this.set(orig.x + lx, orig.y + ly, next)) {
          changed = true;
        }
      }
    }
    return changed;
  }

  swapChars(charIndexA: number, charIndexB: number): boolean {
    if (charIndexA === charIndexB) return false;
    const info = this.charsetInfo();
    if (!info) return false;
    if (charIndexA < 0 || charIndexA >= info.charCount) return false;
    if (charIndexB < 0 || charIndexB >= info.charCount) return false;
    const origA = this.getCharOrigin(charIndexA);
    const origB = this.getCharOrigin(charIndexB);
    if (!origA || !origB) return false;

    const stride = this.sheetWidth();
    let changed = false;
    for (let ly = 0; ly < this.height; ly++) {
      const rowOffsetA = (origA.y + ly) * stride + origA.x;
      const rowOffsetB = (origB.y + ly) * stride + origB.x;
      for (let lx = 0; lx < this.width; lx++) {
        const idxA = rowOffsetA + lx;
        const idxB = rowOffsetB + lx;
        const valA = this.pixels[idxA];
        const valB = this.pixels[idxB];
        if (valA !== valB) {
          this.pixels[idxA] = valB;
          this.pixels[idxB] = valA;
          changed = true;
        }
      }
    }
    return changed;
  }

  hasDrawnPixels(): boolean {
    return this.layers.some((layer) => layer.pixels.some((v) => v !== this.backgroundValue));
  }

  /**
   * Turns slot indices into the palette indices they point to, for when the depth covers the
   * whole palette and slots stop being used. Slots are kept so `directToSlots` can restore them.
   */
  private slotsToDirect(paletteSize: number): void {
    const colorOf = (slot: number) => (this.slots[slot] ?? slot) % paletteSize;
    const bg = this.seeThroughValue;
    this.mapAllPixels(colorOf);
    if (bg !== null) this.transparentSlot = colorOf(bg);
  }

  /**
   * Turns palette indices back into slot indices, reusing the existing slot order where possible.
   * The background color always lands in slot 0. Colors that don't fit are folded into other slots.
   */
  directToSlots(newDepth: ColorDepth = this.depth): void {
    const slots = Array.from({ length: newDepth }, (_, i) => this.slots[i] ?? i);

    const bg = this.seeThroughValue;
    if (bg !== null) {
      const bgAt = slots.indexOf(bg);
      if (bgAt > 0) slots[bgAt] = slots[0];
      slots[0] = bg;
      this.transparentSlot = 0;
    }

    const used = new Set(this.layers.flatMap((layer) => [...new Set(layer.pixels)]));
    const slotOf = new Map<number, number>();
    const taken = new Set<number>(bg !== null ? [0] : []);
    slots.forEach((color, slot) => {
      if (used.has(color) && !slotOf.has(color)) {
        slotOf.set(color, slot);
        taken.add(slot);
      }
    });
    let free = 0;
    for (const color of used) {
      if (slotOf.has(color)) continue;
      while (taken.has(free)) free++;
      if (free < newDepth) {
        slots[free] = color;
        slotOf.set(color, free);
        taken.add(free);
      } else {
        slotOf.set(color, newDepth === 2 ? 1 : color % newDepth);
      }
    }

    this.mapAllPixels((color) => slotOf.get(color)!);
    this.slots = slots;
  }

  /**
   * Changes the bit depth. Pass the size of the graphic's palette to keep the visible colors when
   * the change switches between slots and direct palette colors (see `isDirectColorMode`).
   * Without it, pixel values are kept as they are.
   */
  setBpp(newBpp: Bpp, paletteSize?: number): void {
    const newDepth = depthFromBpp(newBpp);
    if (this.depth === newDepth) return;
    const oldDepth = this.depth;

    if (paletteSize !== undefined && !this.isScreen() && oldDepth !== 256 && newDepth !== 256) {
      const wasDirect = oldDepth >= paletteSize;
      const willBeDirect = newDepth >= paletteSize;
      if (wasDirect && !willBeDirect) {
        this.directToSlots(newDepth);
        this.depth = newDepth;
        return;
      }
      if (!wasDirect && willBeDirect) {
        this.slotsToDirect(paletteSize);
      }
    }
    this.depth = newDepth;

    if (newDepth === 256) {
      // Slotted (1..7 bpp) -> 8bpp direct:
      // Map each pixel from its slot index to the palette index it currently points to
      const colorOf = (slot: number) => this.slots[slot] ?? slot;
      const bg = this.seeThroughValue;
      this.mapAllPixels(colorOf);
      if (bg !== null) this.transparentSlot = colorOf(bg);
      this.slots = [];
    } else if (oldDepth === 256) {
      // 8bpp direct -> slotted (1..7 bpp):
      // Collect unique palette colors used
      const uniqueColors: number[] = [];
      const seen = new Set<number>();
      const addColor = (c: number) => {
        if (!seen.has(c)) {
          seen.add(c);
          uniqueColors.push(c);
        }
      };
      // The background must stay see-through between layers, so give it slot 0
      const bg = this.seeThroughValue;
      if (bg !== null && (bg !== 0 || this.layers.length > 1)) {
        addColor(bg);
        this.transparentSlot = 0;
      }
      for (const layer of this.layers) layer.pixels.forEach(addColor);
      const newSlots: number[] = [];
      const colorToSlot = new Map<number, number>();
      for (let i = 0; i < newDepth; i++) {
        const palIdx = i < uniqueColors.length ? uniqueColors[i] : i;
        newSlots.push(palIdx);
        colorToSlot.set(palIdx, i);
      }
      this.slots = newSlots;
      this.mapAllPixels((c) => colorToSlot.get(c) ?? c % newDepth);
    } else {
      // Slotted to Slotted (1..7 bpp):
      while (this.slots.length < newDepth) {
        this.slots.push(this.slots.length);
      }
      this.slots = this.slots.slice(0, newDepth);

      if (newDepth < oldDepth) {
        if (newDepth === 2) {
          // Down to 1bpp: background becomes 0, anything else becomes 1
          const bg = this.backgroundValue;
          this.mapAllPixels((v) => (v === bg ? 0 : 1));
          if (this.transparentSlot !== null) this.transparentSlot = 0;
        } else {
          this.mapAllPixels((v) => v % newDepth);
          if (this.transparentSlot !== null) this.transparentSlot %= newDepth;
        }
      }
    }

    if (this.isScreen() && this.screenColors && this.kind.kind === 'screen') {
      const totalCells = this.kind.columns * this.kind.rows;
      const newScreenColors = new Uint8Array(totalCells * newDepth);
      for (let i = 0; i < totalCells; i++) {
        for (let s = 0; s < newDepth; s++) {
          if (s < oldDepth) {
            newScreenColors[i * newDepth + s] = this.screenColors[i * oldDepth + s];
          } else {
            newScreenColors[i * newDepth + s] = this.slots[s] ?? s;
          }
        }
      }
      this.screenColors = newScreenColors;
    }
  }

  setDepthAndMode(depth: ColorDepth, pixelMode: PixelMode): void {
    this.setBpp(bppFromDepth(depth));
    this.pixelMode = pixelMode;
  }

  shiftPixels(dx: number, dy: number, charIndex?: number): boolean {
    if (this.isCharset() && charIndex !== undefined) {
      const orig = this.getCharOrigin(charIndex);
      if (!orig) return false;
      const cw = this.width;
      const ch = this.height;
      const temp = new Uint8Array(cw * ch);
      for (let ly = 0; ly < ch; ly++) {
        for (let lx = 0; lx < cw; lx++) {
          temp[ly * cw + lx] = this.getCharPixel(charIndex, lx, ly) ?? 0;
        }
      }
      for (let ly = 0; ly < ch; ly++) {
        for (let lx = 0; lx < cw; lx++) {
          const srcX = (lx - dx + cw) % cw;
          const srcY = (ly - dy + ch) % ch;
          this.setCharPixel(charIndex, lx, ly, temp[srcY * cw + srcX]);
        }
      }
      return true;
    }

    if (this.isScreen() && this.kind.kind === 'screen') {
      const cols = this.kind.columns;
      const rows = this.kind.rows;
      if (!this.screenChars || !this.screenColors) return false;
      const tempChars = new Uint16Array(this.screenChars);
      const tempColors = new Uint8Array(this.screenColors);

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const srcX = (((x - dx) % cols) + cols) % cols;
          const srcY = (((y - dy) % rows) + rows) % rows;
          const dstIdx = y * cols + x;
          const srcIdx = srcY * cols + srcX;
          this.screenChars[dstIdx] = tempChars[srcIdx];
          const dstOff = dstIdx * this.depth;
          const srcOff = srcIdx * this.depth;
          for (let s = 0; s < this.depth; s++) {
            this.screenColors[dstOff + s] = tempColors[srcOff + s];
          }
        }
      }
      return true;
    }

    const w = this.sheetWidth();
    const h = this.sheetHeight();
    const temp = new Uint8Array(this.pixels);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const srcX = (x - dx + w) % w;
        const srcY = (y - dy + h) % h;
        this.pixels[y * w + x] = temp[srcY * w + srcX];
      }
    }
    return true;
  }

  mirrorH(charIndex?: number): boolean {
    if (this.isCharset() && charIndex !== undefined) {
      const orig = this.getCharOrigin(charIndex);
      if (!orig) return false;
      const cw = this.width;
      const ch = this.height;
      for (let ly = 0; ly < ch; ly++) {
        for (let lx = 0; lx < Math.floor(cw / 2); lx++) {
          const oppX = cw - 1 - lx;
          const p1 = this.getCharPixel(charIndex, lx, ly) ?? 0;
          const p2 = this.getCharPixel(charIndex, oppX, ly) ?? 0;
          this.setCharPixel(charIndex, lx, ly, p2);
          this.setCharPixel(charIndex, oppX, ly, p1);
        }
      }
      return true;
    }

    if (this.isScreen() && this.kind.kind === 'screen') {
      const cols = this.kind.columns;
      const rows = this.kind.rows;
      if (!this.screenChars || !this.screenColors) return false;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < Math.floor(cols / 2); x++) {
          const oppX = cols - 1 - x;
          const idx1 = y * cols + x;
          const idx2 = y * cols + oppX;
          const tmpChar = this.screenChars[idx1];
          this.screenChars[idx1] = this.screenChars[idx2];
          this.screenChars[idx2] = tmpChar;
          const off1 = idx1 * this.depth;
          const off2 = idx2 * this.depth;
          for (let s = 0; s < this.depth; s++) {
            const tmpColor = this.screenColors[off1 + s];
            this.screenColors[off1 + s] = this.screenColors[off2 + s];
            this.screenColors[off2 + s] = tmpColor;
          }
        }
      }
      return true;
    }

    const w = this.sheetWidth();
    const h = this.sheetHeight();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < Math.floor(w / 2); x++) {
        const oppX = w - 1 - x;
        const idx1 = y * w + x;
        const idx2 = y * w + oppX;
        const tmp = this.pixels[idx1];
        this.pixels[idx1] = this.pixels[idx2];
        this.pixels[idx2] = tmp;
      }
    }
    return true;
  }

  mirrorV(charIndex?: number): boolean {
    if (this.isCharset() && charIndex !== undefined) {
      const orig = this.getCharOrigin(charIndex);
      if (!orig) return false;
      const cw = this.width;
      const ch = this.height;
      for (let lx = 0; lx < cw; lx++) {
        for (let ly = 0; ly < Math.floor(ch / 2); ly++) {
          const oppY = ch - 1 - ly;
          const p1 = this.getCharPixel(charIndex, lx, ly) ?? 0;
          const p2 = this.getCharPixel(charIndex, lx, oppY) ?? 0;
          this.setCharPixel(charIndex, lx, ly, p2);
          this.setCharPixel(charIndex, lx, oppY, p1);
        }
      }
      return true;
    }

    if (this.isScreen() && this.kind.kind === 'screen') {
      const cols = this.kind.columns;
      const rows = this.kind.rows;
      if (!this.screenChars || !this.screenColors) return false;
      for (let x = 0; x < cols; x++) {
        for (let y = 0; y < Math.floor(rows / 2); y++) {
          const oppY = rows - 1 - y;
          const idx1 = y * cols + x;
          const idx2 = oppY * cols + x;
          const tmpChar = this.screenChars[idx1];
          this.screenChars[idx1] = this.screenChars[idx2];
          this.screenChars[idx2] = tmpChar;
          const off1 = idx1 * this.depth;
          const off2 = idx2 * this.depth;
          for (let s = 0; s < this.depth; s++) {
            const tmpColor = this.screenColors[off1 + s];
            this.screenColors[off1 + s] = this.screenColors[off2 + s];
            this.screenColors[off2 + s] = tmpColor;
          }
        }
      }
      return true;
    }

    const w = this.sheetWidth();
    const h = this.sheetHeight();
    for (let x = 0; x < w; x++) {
      for (let y = 0; y < Math.floor(h / 2); y++) {
        const oppY = h - 1 - y;
        const idx1 = y * w + x;
        const idx2 = oppY * w + x;
        const tmp = this.pixels[idx1];
        this.pixels[idx1] = this.pixels[idx2];
        this.pixels[idx2] = tmp;
      }
    }
    return true;
  }

  wouldRotationLoseData(clockwise: boolean, charIndex?: number): boolean {
    if (this.isCharset() && charIndex !== undefined) {
      if (this.width === this.height) return false;
    } else if (this.isCharset()) {
      if (this.sheetWidth() === this.sheetHeight()) return false;
    } else if (this.isScreen() && this.kind.kind === 'screen') {
      const cols = this.kind.columns;
      const rows = this.kind.rows;
      if (cols === rows) return false;
      if (!this.screenChars) return false;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const charCode = this.screenChars[y * cols + x];
          if (charCode !== 32) {
            const targetX = clockwise ? rows - 1 - y : y;
            const targetY = clockwise ? x : cols - 1 - x;
            if (targetX < 0 || targetX >= cols || targetY < 0 || targetY >= rows) {
              return true;
            }
          }
        }
      }
      return false;
    } else if (this.width === this.height) {
      return false;
    }

    const w = this.sheetWidth();
    const h = this.sheetHeight();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = this.pixels[y * w + x];
        if (val !== this.backgroundValue) {
          const targetX = clockwise ? h - 1 - y : y;
          const targetY = clockwise ? x : w - 1 - x;
          if (targetX < 0 || targetX >= w || targetY < 0 || targetY >= h) {
            return true;
          }
        }
      }
    }
    return false;
  }

  rotate(clockwise: boolean, charIndex?: number): boolean {
    if (this.isCharset() && charIndex !== undefined) {
      const orig = this.getCharOrigin(charIndex);
      if (!orig) return false;
      const cw = this.width;
      const ch = this.height;
      const temp = new Uint8Array(cw * ch);
      for (let ly = 0; ly < ch; ly++) {
        for (let lx = 0; lx < cw; lx++) {
          temp[ly * cw + lx] = this.getCharPixel(charIndex, lx, ly) ?? 0;
        }
      }
      for (let ly = 0; ly < ch; ly++) {
        for (let lx = 0; lx < cw; lx++) {
          this.setCharPixel(charIndex, lx, ly, 0);
        }
      }
      for (let ly = 0; ly < ch; ly++) {
        for (let lx = 0; lx < cw; lx++) {
          const val = temp[ly * cw + lx];
          if (val !== 0) {
            const targetX = clockwise ? ch - 1 - ly : ly;
            const targetY = clockwise ? lx : cw - 1 - lx;
            if (targetX >= 0 && targetX < cw && targetY >= 0 && targetY < ch) {
              this.setCharPixel(charIndex, targetX, targetY, val);
            }
          }
        }
      }
      return true;
    }

    if (this.isScreen() && this.kind.kind === 'screen') {
      const cols = this.kind.columns;
      const rows = this.kind.rows;
      if (!this.screenChars || !this.screenColors) return false;
      const tempChars = new Uint16Array(this.screenChars);
      const tempColors = new Uint8Array(this.screenColors);
      this.clearScreen(32, this.slots);

      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const srcIdx = y * cols + x;
          const targetX = clockwise ? rows - 1 - y : y;
          const targetY = clockwise ? x : cols - 1 - x;
          if (targetX >= 0 && targetX < cols && targetY >= 0 && targetY < rows) {
            const dstIdx = targetY * cols + targetX;
            this.screenChars[dstIdx] = tempChars[srcIdx];
            const dstOff = dstIdx * this.depth;
            const srcOff = srcIdx * this.depth;
            for (let s = 0; s < this.depth; s++) {
              this.screenColors[dstOff + s] = tempColors[srcOff + s];
            }
          }
        }
      }
      return true;
    }

    const w = this.sheetWidth();
    const h = this.sheetHeight();
    const temp = new Uint8Array(this.pixels);
    const bg = this.backgroundValue;
    this.pixels.fill(bg);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = temp[y * w + x];
        if (val !== bg) {
          const targetX = clockwise ? h - 1 - y : y;
          const targetY = clockwise ? x : w - 1 - x;
          if (targetX >= 0 && targetX < w && targetY >= 0 && targetY < h) {
            this.pixels[targetY * w + targetX] = val;
          }
        }
      }
    }
    return true;
  }

  /**
   * Copies the graphic. `copyBuffer` decides what the copy gets for each of the arrays holding its
   * contents, which are always gone through in the same order. By default they are copied too.
   */
  clone(copyBuffer: (buffer: PixelBuffer) => PixelBuffer = (buffer) => buffer.slice()): Graphic {
    let copy: Graphic;
    if (this.kind.kind === 'screen') {
      copy = new Graphic(
        this.name,
        { ...this.kind },
        this.width,
        this.height,
        this.depth,
        this.pixelMode,
        { ...this.palette },
        [...this.slots],
        this.transparentSlot,
        new Uint8Array(0),
        this.screenChars && (copyBuffer(this.screenChars) as Uint16Array),
        this.screenColors && (copyBuffer(this.screenColors) as Uint8Array)
      );
    } else {
      copy = new Graphic(
        this.name,
        this.kind.kind === 'charset' ? { ...this.kind } : { kind: 'sprite' },
        this.width,
        this.height,
        this.depth,
        this.pixelMode,
        { ...this.palette },
        [...this.slots],
        this.transparentSlot,
        new Uint8Array(0)
      );
      copy.layers = this.layers.map((layer) => ({ ...layer, pixels: copyBuffer(layer.pixels) as Uint8Array }));
      copy.activeLayerIndex = this.activeLayerIndex;
    }
    copy.zoomIndex = this.zoomIndex;
    if (this.tracingImage) {
      copy.tracingImage = { ...this.tracingImage };
    }
    return copy;
  }

  toJson(): GraphicJson {
    const useTwoHexChars = this.depth > 16;
    const base: GraphicJson = {
      name: this.name,
      kind: this.kind.kind,
      width: this.width,
      height: this.height,
      depth: this.depth,
      bpp: this.bpp,
      pixel_mode: this.pixelMode,
      pixel_aspect: this.pixelAspectRatio,
      palette: `${this.palette.kind}:${this.palette.id}`,
      slots: [...this.slots],
      transparent_slot: this.transparentSlot,
      pixels: '',
    };

    if (this.kind.kind === 'screen') {
      base.kind = 'screen';
      base.screen_columns = this.kind.columns;
      base.screen_rows = this.kind.rows;
      base.charset_id = this.kind.charsetId;
      base.screen_chars = Array.from(this.screenChars ?? []);
      base.screen_colors = Array.from(this.screenColors ?? []);
      base.pixels = '';
    } else if (this.kind.kind === 'charset') {
      base.char_width = this.width;
      base.char_height = this.height;
      base.char_count = this.kind.charCount;
      base.columns = this.kind.columns;

      const charStrings: string[] = [];
      for (let c = 0; c < this.kind.charCount; c++) {
        let str = '';
        for (let ly = 0; ly < this.height; ly++) {
          for (let lx = 0; lx < this.width; lx++) {
            const v = this.getCharPixel(c, lx, ly) ?? 0;
            str += useTwoHexChars ? v.toString(16).padStart(2, '0') : v.toString(16);
          }
        }
        charStrings.push(str);
      }
      base.pixels = charStrings;
    } else {
      const digits = useTwoHexChars ? 2 : 1;
      const only = this.layers[0];
      if (this.layers.length === 1 && only.visible && only.name === DEFAULT_LAYER_NAME) {
        // Entire sprite in a single string
        base.pixels = pixelsToHex(only.pixels, digits);
      } else {
        base.layers = this.layers.map((layer) => ({
          name: layer.name,
          visible: layer.visible,
          pixels: pixelsToHex(layer.pixels, digits),
        }));
        base.active_layer = this.activeLayerIndex;
      }
    }

    if (this.zoomIndex !== undefined) {
      base.zoom_index = this.zoomIndex;
    }

    if (this.tracingImage) {
      base.tracing_image = { ...this.tracingImage };
    }

    return base;
  }

  static fromJson(json: GraphicJson): Graphic {
    let kind: GraphicKind;
    let width = json.width;
    let height = json.height;

    if (json.kind === 'charset') {
      const charWidth = json.char_width ?? (json.width > 32 ? 8 : json.width) ?? 8;
      const charHeight = json.char_height ?? (json.height > 32 ? 8 : json.height) ?? 8;
      const charCount = json.char_count ?? 256;
      const columns = json.columns ?? 16;
      kind = {
        kind: 'charset',
        charWidth,
        charHeight,
        charCount,
        columns,
      };
      width = charWidth;
      height = charHeight;
    } else if (json.kind === 'screen') {
      const columns = json.screen_columns ?? json.width ?? 40;
      const rows = json.screen_rows ?? json.height ?? 25;
      kind = {
        kind: 'screen',
        columns,
        rows,
        charsetId: json.charset_id,
      };
      width = columns;
      height = rows;
    } else {
      kind = { kind: 'sprite' };
    }

    const paletteParts = json.palette.split(':');
    const paletteRef: PaletteRef =
      paletteParts.length === 2
        ? { kind: paletteParts[0] as 'builtin' | 'custom', id: paletteParts[1] }
        : { kind: 'builtin', id: json.palette };

    const parsedDepth = (Number(json.depth) || (json.bpp ? depthFromBpp(json.bpp as Bpp) : 2)) as ColorDepth;
    const pixelMode = json.pixel_mode ?? (json.pixel_aspect === '2:1' ? 'wide' : 'hires');
    const useTwoHexChars = parsedDepth > 16;

    const screenChars = json.screen_chars ? new Uint16Array(json.screen_chars) : undefined;
    const screenColors = json.screen_colors ? new Uint8Array(json.screen_colors) : undefined;

    const graphic = new Graphic(
      json.name,
      kind,
      width,
      height,
      parsedDepth,
      pixelMode,
      paletteRef,
      json.slots ? [...json.slots] : [],
      json.transparent_slot,
      undefined,
      screenChars,
      screenColors
    );

    if (graphic.isScreen()) {
      return graphic;
    }

    if (graphic.isSprite() && json.layers && json.layers.length > 0) {
      graphic.layers = json.layers.map((layer) => {
        const pixels = new Uint8Array(width * height);
        readHexPixels(layer.pixels, useTwoHexChars, pixels);
        return { name: layer.name, visible: layer.visible !== false, pixels };
      });
      const active = Math.trunc(json.active_layer ?? 0) || 0;
      graphic.activeLayerIndex = Math.max(0, Math.min(active, graphic.layers.length - 1));
    } else if (typeof json.pixels === 'string') {
      readHexPixels(json.pixels, useTwoHexChars, graphic.pixels);
    } else if (Array.isArray(json.pixels)) {
      if (json.pixels.length > 0 && typeof json.pixels[0] === 'string') {
        const charStrs = json.pixels as string[];
        if (graphic.isCharset()) {
          const info = graphic.charsetInfo()!;
          const step = useTwoHexChars ? 2 : 1;
          for (let c = 0; c < charStrs.length && c < info.charCount; c++) {
            const str = charStrs[c];
            for (let ly = 0; ly < graphic.height; ly++) {
              for (let lx = 0; lx < graphic.width; lx++) {
                const charPixelIdx = ly * graphic.width + lx;
                const strIdx = charPixelIdx * step;
                if (strIdx < str.length) {
                  const val = useTwoHexChars
                    ? parseInt(str.slice(strIdx, strIdx + 2), 16) || 0
                    : parseInt(str[strIdx], 16) || 0;
                  graphic.setCharPixel(c, lx, ly, val);
                }
              }
            }
          }
        } else {
          // If a sprite was stored as an array of strings
          readHexPixels(charStrs.join(''), useTwoHexChars, graphic.pixels);
        }
      } else {
        // Flat number array (backward compatibility)
        const numArr = json.pixels as number[];
        for (let i = 0; i < numArr.length && i < graphic.pixels.length; i++) {
          graphic.pixels[i] = numArr[i];
        }
      }
    }

    if (json.zoom_index !== undefined) {
      graphic.zoomIndex = json.zoom_index;
    }

    if (json.tracing_image) {
      graphic.tracingImage = { ...json.tracing_image };
    }

    return graphic;
  }
}
