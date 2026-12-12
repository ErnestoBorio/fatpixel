export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function rgbHex(hex: number): Rgb {
  return {
    r: (hex >> 16) & 0xff,
    g: (hex >> 8) & 0xff,
    b: hex & 0xff,
  };
}

export function rgbToHexStr(rgb: Rgb): string {
  const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

export function hexStrToRgb(str: string): Rgb {
  const hex = parseInt(str.replace(/^#/, ''), 16);
  return rgbHex(hex);
}

export interface Palette {
  id: string;
  name: string;
  colors: Rgb[];
}

export type PaletteRef =
  | { kind: 'builtin'; id: string }
  | { kind: 'custom'; id: string };

export function parsePaletteRef(str: string): PaletteRef {
  if (str.startsWith('builtin:')) {
    return { kind: 'builtin', id: str.slice(8) };
  }
  if (str.startsWith('custom:')) {
    return { kind: 'custom', id: str.slice(7) };
  }
  return { kind: 'builtin', id: str };
}

export function paletteRefToString(ref: PaletteRef): string {
  return `${ref.kind}:${ref.id}`;
}

export const C64_PEPTO_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0xffffff), // 1: White
  rgbHex(0x880000), // 2: Red
  rgbHex(0xaaffee), // 3: Cyan
  rgbHex(0xcc44cc), // 4: Purple
  rgbHex(0x00cc55), // 5: Green
  rgbHex(0x0000aa), // 6: Blue
  rgbHex(0xeeee77), // 7: Yellow
  rgbHex(0xdd8855), // 8: Orange
  rgbHex(0x664400), // 9: Brown
  rgbHex(0xff7777), // 10: Light Red
  rgbHex(0x333333), // 11: Dark Grey
  rgbHex(0x777777), // 12: Grey
  rgbHex(0xaaff66), // 13: Light Green
  rgbHex(0x0088ff), // 14: Light Blue
  rgbHex(0xbbbbbb), // 15: Light Grey
];

export const C64_COLOR_NAMES = [
  'Black',
  'White',
  'Red',
  'Cyan',
  'Purple',
  'Green',
  'Blue',
  'Yellow',
  'Orange',
  'Brown',
  'Light Red',
  'Dark Grey',
  'Grey',
  'Light Green',
  'Light Blue',
  'Light Grey',
];

export const DREAN_16_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0x0000ff), // 1: Blue
  rgbHex(0xff0000), // 2: Red
  rgbHex(0xff00ff), // 3: Magenta
  rgbHex(0x00ff00), // 4: Green
  rgbHex(0x00ffff), // 5: Cyan
  rgbHex(0xffff00), // 6: Yellow
  rgbHex(0xffffff), // 7: White
  rgbHex(0xffdbac), // 8: Light Skin
  rgbHex(0x8b4513), // 9: Brown
  rgbHex(0x008080), // 10: Teal
  rgbHex(0x8a2be2), // 11: Violet
  rgbHex(0x87ceeb), // 12: Sky Blue
  rgbHex(0xff8000), // 13: Orange
  rgbHex(0xababab), // 14: Light Gray
  rgbHex(0x575757), // 15: Dark Gray
];

export const DREAN_COLOR_NAMES = [
  'Black',
  'Blue',
  'Red',
  'Magenta',
  'Green',
  'Cyan',
  'Yellow',
  'White',
  'Light Skin',
  'Brown',
  'Teal',
  'Violet',
  'Sky Blue',
  'Orange',
  'Light Gray',
  'Dark Gray',
];

export const DREAN_32_COLORS: Rgb[] = [
  { r: 0, g: 0, b: 0 },       // 0: Black
  { r: 68, g: 68, b: 68 },    // 1: Dark Grey
  { r: 128, g: 128, b: 128 }, // 2: Mid Grey
  { r: 192, g: 192, b: 192 }, // 3: Light Grey
  { r: 255, g: 255, b: 255 }, // 4: White
  { r: 84, g: 42, b: 14 },    // 5: Dark Brown
  { r: 166, g: 107, b: 56 },  // 6: Light Brown
  { r: 232, g: 181, b: 152 }, // 7: Light Skin
  { r: 84, g: 13, b: 38 },    // 8: Dark Burgundy
  { r: 168, g: 42, b: 80 },   // 9: Light Burgundy
  { r: 196, g: 24, b: 24 },   // 10: Dark Red
  { r: 255, g: 96, b: 92 },   // 11: Light Red
  { r: 217, g: 88, b: 0 },    // 12: Dark Orange
  { r: 255, g: 154, b: 36 },  // 13: Light Orange
  { r: 204, g: 168, b: 0 },   // 14: Dark Yellow
  { r: 255, g: 242, b: 88 },  // 15: Light Yellow
  { r: 90, g: 148, b: 16 },   // 16: Dark Lime
  { r: 175, g: 240, b: 62 },  // 17: Light Lime
  { r: 16, g: 112, b: 48 },   // 18: Dark Green
  { r: 60, g: 224, b: 116 },  // 19: Light Green
  { r: 166, g: 255, b: 200 }, // 20: Mint
  { r: 10, g: 94, b: 94 },    // 21: Dark Teal
  { r: 50, g: 189, b: 174 },  // 22: Light Teal
  { r: 0, g: 139, b: 158 },   // 23: Dark Cyan
  { r: 94, g: 235, b: 255 },  // 24: Light Cyan
  { r: 26, g: 42, b: 166 },   // 25: Dark Blue
  { r: 117, g: 150, b: 255 }, // 26: Light Blue
  { r: 93, g: 30, b: 176 },   // 27: Dark Violet
  { r: 188, g: 122, b: 255 }, // 28: Light Violet
  { r: 173, g: 22, b: 140 },  // 29: Dark Magenta
  { r: 255, g: 107, b: 226 }, // 30: Light Magenta
  { r: 245, g: 56, b: 140 },  // 31: Hot Rose
];

export const DREAN_32_COLOR_NAMES = [
  'Black',
  'Dark Grey',
  'Mid Grey',
  'Light Grey',
  'White',
  'Dark Brown',
  'Light Brown',
  'Light Skin',
  'Dark Burgundy',
  'Light Burgundy',
  'Dark Red',
  'Light Red',
  'Dark Orange',
  'Light Orange',
  'Dark Yellow',
  'Light Yellow',
  'Dark Lime',
  'Light Lime',
  'Dark Green',
  'Light Green',
  'Mint',
  'Dark Teal',
  'Light Teal',
  'Dark Cyan',
  'Light Cyan',
  'Dark Blue',
  'Light Blue',
  'Dark Violet',
  'Light Violet',
  'Dark Magenta',
  'Light Magenta',
  'Hot Rose',
];

export const MONO_2_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0xffffff), // 1: White
];

export const CGA_COOL_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0x55ffff), // 1: Cyan
  rgbHex(0xff55ff), // 2: Magenta
  rgbHex(0xffffff), // 3: White
];

export const CGA_WARM_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0x55ff55), // 1: Green
  rgbHex(0xff5555), // 2: Red
  rgbHex(0xffff55), // 3: Yellow
];

// Alias for backwards compatibility
export const CGA_4_COLORS = CGA_COOL_COLORS;

export const CGA_COOL_NAMES = ['Black', 'Cyan', 'Magenta', 'White'];
export const CGA_WARM_NAMES = ['Black', 'Green', 'Red', 'Yellow'];

export const GAMEBOY_4_COLORS: Rgb[] = [
  rgbHex(0x9bbc0f), // 0 (00): Lightest Green (brightest)
  rgbHex(0x8bac0f), // 1 (01): Light Green
  rgbHex(0x306230), // 2 (10): Dark Green
  rgbHex(0x0f380f), // 3 (11): Darkest Green (darkest)
];

export const GAMEBOY_COLOR_NAMES = [
  'Lightest Green (White)',
  'Light Green',
  'Dark Green',
  'Darkest Green (Black)',
];

export const TELETEXT_8_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0xd70000), // 1: Red
  rgbHex(0x00d700), // 2: Green
  rgbHex(0xd7d700), // 3: Yellow
  rgbHex(0x0000d7), // 4: Blue
  rgbHex(0xd700d7), // 5: Magenta
  rgbHex(0x00d7d7), // 6: Cyan
  rgbHex(0xffffff), // 7: White
];

export const TELETEXT_COLOR_NAMES = [
  'Black',
  'Red',
  'Green',
  'Yellow',
  'Blue',
  'Magenta',
  'Cyan',
  'White',
];

export const ZX_16_COLORS: Rgb[] = [
  // 0-7: Normal intensity (dark)
  rgbHex(0x000000), // 0: Black
  rgbHex(0x0000d7), // 1: Blue
  rgbHex(0xd70000), // 2: Red
  rgbHex(0xd700d7), // 3: Magenta
  rgbHex(0x00d700), // 4: Green
  rgbHex(0x00d7d7), // 5: Cyan
  rgbHex(0xd7d700), // 6: Yellow
  rgbHex(0xd7d7d7), // 7: Grey (Dark White)
  // 8-15: Bright intensity (light)
  rgbHex(0x000000), // 8: Bright Black (just black)
  rgbHex(0x0000ff), // 9: Bright Blue
  rgbHex(0xff0000), // 10: Bright Red
  rgbHex(0xff00ff), // 11: Bright Magenta
  rgbHex(0x00ff00), // 12: Bright Green
  rgbHex(0x00ffff), // 13: Bright Cyan
  rgbHex(0xffff00), // 14: Bright Yellow
  rgbHex(0xffffff), // 15: Bright White
];

export const ZX_COLOR_NAMES = [
  'Black',
  'Blue',
  'Red',
  'Magenta',
  'Green',
  'Cyan',
  'Yellow',
  'Grey',
  'Bright Black',
  'Bright Blue',
  'Bright Red',
  'Bright Magenta',
  'Bright Green',
  'Bright Cyan',
  'Bright Yellow',
  'Bright White',
];

// Alias for backwards compatibility
export const ZX_8_COLORS = ZX_16_COLORS.slice(0, 8);

export const PICO_8_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0x1d2b53), // 1: Dark Blue
  rgbHex(0x7e2553), // 2: Dark Purple
  rgbHex(0x008751), // 3: Dark Green
  rgbHex(0xab5236), // 4: Brown
  rgbHex(0x5f574f), // 5: Dark Gray
  rgbHex(0xc2c3c7), // 6: Light Gray
  rgbHex(0xfff1e8), // 7: White
  rgbHex(0xff004d), // 8: Red
  rgbHex(0xffa300), // 9: Orange
  rgbHex(0xffec27), // 10: Yellow
  rgbHex(0x00e436), // 11: Green
  rgbHex(0x29adff), // 12: Blue
  rgbHex(0x83769c), // 13: Lavender
  rgbHex(0xff77a8), // 14: Pink
  rgbHex(0xffccaa), // 15: Peach
];

export const PICO_8_NAMES = [
  'Black',
  'Dark Blue',
  'Dark Purple',
  'Dark Green',
  'Brown',
  'Dark Gray',
  'Light Gray',
  'White',
  'Red',
  'Orange',
  'Yellow',
  'Green',
  'Blue',
  'Lavender',
  'Pink',
  'Peach',
];

export const EGA_16_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0x0000aa), // 1: Blue
  rgbHex(0x00aa00), // 2: Green
  rgbHex(0x00aaaa), // 3: Cyan
  rgbHex(0xaa0000), // 4: Red
  rgbHex(0xaa00aa), // 5: Magenta
  rgbHex(0xaa5500), // 6: Brown
  rgbHex(0xaaaaaa), // 7: Light Gray
  rgbHex(0x555555), // 8: Dark Gray
  rgbHex(0x5555ff), // 9: Bright Blue
  rgbHex(0x55ff55), // 10: Bright Green
  rgbHex(0x55ffff), // 11: Bright Cyan
  rgbHex(0xff5555), // 12: Bright Red
  rgbHex(0xff55ff), // 13: Bright Magenta
  rgbHex(0xffff55), // 14: Yellow
  rgbHex(0xffffff), // 15: Bright White
];

export const EGA_COLOR_NAMES = [
  'Black',
  'Blue',
  'Green',
  'Cyan',
  'Red',
  'Magenta',
  'Brown',
  'Light Gray',
  'Dark Gray',
  'Bright Blue',
  'Bright Green',
  'Bright Cyan',
  'Bright Red',
  'Bright Magenta',
  'Yellow',
  'Bright White',
];

export const MSX_16_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Transparent
  rgbHex(0x000000), // 1: Black
  rgbHex(0x3eb849), // 2: Medium Green
  rgbHex(0x74d07d), // 3: Light Green
  rgbHex(0x5955e0), // 4: Dark Blue
  rgbHex(0x8076f1), // 5: Light Blue
  rgbHex(0xb95e51), // 6: Dark Red
  rgbHex(0x65dbef), // 7: Cyan
  rgbHex(0xdb6559), // 8: Medium Red
  rgbHex(0xff897d), // 9: Light Red
  rgbHex(0xccc35e), // 10: Dark Yellow
  rgbHex(0xded087), // 11: Light Yellow
  rgbHex(0x3aa241), // 12: Dark Green
  rgbHex(0xb766b5), // 13: Magenta
  rgbHex(0xcccccc), // 14: Gray
  rgbHex(0xffffff), // 15: White
];

export const MSX_COLOR_NAMES = [
  'Transparent',
  'Black',
  'Medium Green',
  'Light Green',
  'Dark Blue',
  'Light Blue',
  'Dark Red',
  'Cyan',
  'Medium Red',
  'Light Red',
  'Dark Yellow',
  'Light Yellow',
  'Dark Green',
  'Magenta',
  'Gray',
  'White',
];

export const APPLE_II_16_COLORS: Rgb[] = [
  rgbHex(0x000000), // 0: Black
  rgbHex(0x901740), // 1: Deep Red
  rgbHex(0x402ca5), // 2: Dark Blue
  rgbHex(0xd043e5), // 3: Purple
  rgbHex(0x006940), // 4: Dark Green
  rgbHex(0x808080), // 5: Dark Gray
  rgbHex(0x2f95e5), // 6: Medium Blue
  rgbHex(0xbfabff), // 7: Light Blue
  rgbHex(0x405400), // 8: Brown
  rgbHex(0xdf6b00), // 9: Orange
  rgbHex(0xa0a0a0), // 10: Light Gray
  rgbHex(0xff8c85), // 11: Pink
  rgbHex(0x2fd340), // 12: Light Green
  rgbHex(0xdfe840), // 13: Yellow
  rgbHex(0x6fe5a5), // 14: Aquamarine
  rgbHex(0xffffff), // 15: White
];

export const APPLE_II_COLOR_NAMES = [
  'Black',
  'Deep Red',
  'Dark Blue',
  'Purple',
  'Dark Green',
  'Dark Gray',
  'Medium Blue',
  'Light Blue',
  'Brown',
  'Orange',
  'Light Gray',
  'Pink',
  'Light Green',
  'Yellow',
  'Aquamarine',
  'White',
];

export const AMIGA_32_COLORS: Rgb[] = [
  rgbHex(0x0055aa), // 0: Workbench Blue
  rgbHex(0xffffff), // 1: White
  rgbHex(0x000000), // 2: Black
  rgbHex(0xff8800), // 3: Orange
  rgbHex(0x555555), // 4: Dark Gray
  rgbHex(0xaaaaaa), // 5: Light Gray
  rgbHex(0x0088ff), // 6: Sky Blue
  rgbHex(0xee0000), // 7: Red
  rgbHex(0x00cc00), // 8: Green
  rgbHex(0x0000cc), // 9: Deep Blue
  rgbHex(0xeeee00), // 10: Yellow
  rgbHex(0xcc00cc), // 11: Magenta
  rgbHex(0x00cccc), // 12: Cyan
  rgbHex(0x884400), // 13: Brown
  rgbHex(0xffaaaa), // 14: Light Red
  rgbHex(0xaaffaa), // 15: Light Green
  rgbHex(0xaaaaff), // 16: Light Blue
  rgbHex(0xffcc88), // 17: Peach
  rgbHex(0x662200), // 18: Dark Brown
  rgbHex(0x333333), // 19: Charcoal
  rgbHex(0x666666), // 20: Medium Gray
  rgbHex(0xcccccc), // 21: Silver
  rgbHex(0x880000), // 22: Crimson
  rgbHex(0x005500), // 23: Forest Green
  rgbHex(0x000066), // 24: Navy
  rgbHex(0x999900), // 25: Olive
  rgbHex(0x660066), // 26: Purple
  rgbHex(0x006666), // 27: Teal
  rgbHex(0xff5500), // 28: Amber
  rgbHex(0xff8888), // 29: Coral
  rgbHex(0xffff88), // 30: Pale Yellow
  rgbHex(0x88ff88), // 31: Pale Green
];

export const AMIGA_COLOR_NAMES = [
  'Workbench Blue',
  'White',
  'Black',
  'Orange',
  'Dark Gray',
  'Light Gray',
  'Sky Blue',
  'Red',
  'Green',
  'Deep Blue',
  'Yellow',
  'Magenta',
  'Cyan',
  'Brown',
  'Light Red',
  'Light Green',
  'Light Blue',
  'Peach',
  'Dark Brown',
  'Charcoal',
  'Medium Gray',
  'Silver',
  'Crimson',
  'Forest Green',
  'Navy',
  'Olive',
  'Purple',
  'Teal',
  'Amber',
  'Coral',
  'Pale Yellow',
  'Pale Green',
];

export const NES_64_COLORS: Rgb[] = [
  // Row 0
  0x666666, 0x002a88, 0x1412a7, 0x3b00a4, 0x5c007e, 0x6e0040, 0x6c0600, 0x561d00,
  0x333500, 0x0b4800, 0x005200, 0x004f08, 0x00404d, 0x000000, 0x000000, 0x000000,
  // Row 1
  0xadadad, 0x155fd9, 0x4240ff, 0x7527fe, 0xa01acc, 0xb71e7b, 0xb53120, 0x994e00,
  0x6b6d00, 0x388700, 0x0c9300, 0x008f32, 0x007c8d, 0x000000, 0x000000, 0x000000,
  // Row 2
  0xffffff, 0x64b0ff, 0x9290ff, 0xc676ff, 0xf36aff, 0xfe6ecc, 0xfe8170, 0xea9e22,
  0xbcbe00, 0x88d800, 0x5ce430, 0x45e082, 0x48cdde, 0x4f4f4f, 0x000000, 0x000000,
  // Row 3
  0xffffff, 0xc0e0ff, 0xd3d2ff, 0xe8c8ff, 0xfbc2ff, 0xfec4ea, 0xfeccc5, 0xf7d8a5,
  0xe4e594, 0xcfef96, 0xbdf4ab, 0xb3f3cc, 0xb5ebf2, 0xb8b8b8, 0x000000, 0x000000,
].map(rgbHex);

export function createSegaMasterSystemColors(): Rgb[] {
  const steps = [0, 85, 170, 255];
  const colors: Rgb[] = [];
  for (let r = 0; r < 4; r++) {
    for (let g = 0; g < 4; g++) {
      for (let b = 0; b < 4; b++) {
        colors.push({ r: steps[r], g: steps[g], b: steps[b] });
      }
    }
  }
  return colors;
}

export const SEGA_MASTER_SYSTEM_64_COLORS: Rgb[] = createSegaMasterSystemColors();

export function createVga256Colors(): Rgb[] {
  const colors: Rgb[] = [];
  // 0-15: Standard 16 CGA/EGA colors
  const standard16 = [
    0x000000, 0x0000aa, 0x00aa00, 0x00aaaa,
    0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa,
    0x555555, 0x5555ff, 0x55ff55, 0x55ffff,
    0xff5555, 0xff55ff, 0xffff55, 0xffffff,
  ];
  for (const hex of standard16) {
    colors.push(rgbHex(hex));
  }
  // 16-231: 6x6x6 color cube (216 colors)
  const steps = [0, 51, 102, 153, 204, 255];
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        colors.push({ r: steps[r], g: steps[g], b: steps[b] });
      }
    }
  }
  // 232-255: 24 grayscale steps
  for (let i = 0; i < 24; i++) {
    const val = Math.round((i + 1) * (255 / 25));
    colors.push({ r: val, g: val, b: val });
  }
  return colors;
}

export const VGA_256_COLORS: Rgb[] = createVga256Colors();

export const DEFAULT_PALETTE_ID = 'c64-pepto';

export function isPowerOfTwo(n: number): boolean {
  return n >= 2 && n <= 256 && (n & (n - 1)) === 0;
}

export const BUILTIN_PALETTES: Palette[] = [
  {
    id: DEFAULT_PALETTE_ID,
    name: 'Commodore 64',
    colors: C64_PEPTO_COLORS,
  },
  {
    id: 'drean16',
    name: 'Drean16',
    colors: DREAN_16_COLORS,
  },
  {
    id: 'drean32',
    name: 'Drean32',
    colors: DREAN_32_COLORS,
  },
  {
    id: 'zx',
    name: 'ZX Spectrum',
    colors: ZX_16_COLORS,
  },
  {
    id: 'pico',
    name: 'PICO-8',
    colors: PICO_8_COLORS,
  },
  {
    id: 'ega',
    name: 'EGA',
    colors: EGA_16_COLORS,
  },
  {
    id: 'msx',
    name: 'MSX',
    colors: MSX_16_COLORS,
  },
  {
    id: 'apple-ii',
    name: 'Apple II',
    colors: APPLE_II_16_COLORS,
  },
  {
    id: 'amiga',
    name: 'Commodore Amiga',
    colors: AMIGA_32_COLORS,
  },
  {
    id: 'nes',
    name: 'NES',
    colors: NES_64_COLORS,
  },
  {
    id: 'sms',
    name: 'Sega Master System',
    colors: SEGA_MASTER_SYSTEM_64_COLORS,
  },
  {
    id: 'vga',
    name: 'VGA',
    colors: VGA_256_COLORS,
  },
  {
    id: 'teletext',
    name: 'Teletext',
    colors: TELETEXT_8_COLORS,
  },
  {
    id: 'cga-cool',
    name: 'CGA Cool',
    colors: CGA_COOL_COLORS,
  },
  {
    id: 'cga-warm',
    name: 'CGA Warm',
    colors: CGA_WARM_COLORS,
  },
  {
    id: 'gameboy',
    name: 'Game Boy',
    colors: GAMEBOY_4_COLORS,
  },
  {
    id: 'mono',
    name: 'Monochrome',
    colors: MONO_2_COLORS,
  },
];

export function getBuiltinPalette(id: string): Palette | undefined {
  if (id === 'drean-64' || id === 'drean-16' || id === 'drean 64' || id === 'drean 16') {
    return BUILTIN_PALETTES.find((p) => p.id === 'drean16');
  }
  if (id === 'drean-32' || id === 'drean 32') {
    return BUILTIN_PALETTES.find((p) => p.id === 'drean32');
  }
  if (id === 'zx-16' || id === 'zx-8' || id === 'zx-spectrum') return BUILTIN_PALETTES.find((p) => p.id === 'zx');
  if (id === 'pico-8') return BUILTIN_PALETTES.find((p) => p.id === 'pico');
  if (id === 'ega-16') return BUILTIN_PALETTES.find((p) => p.id === 'ega');
  if (id === 'msx-16') return BUILTIN_PALETTES.find((p) => p.id === 'msx');
  if (id === 'apple-ii-16') return BUILTIN_PALETTES.find((p) => p.id === 'apple-ii');
  if (id === 'amiga-32') return BUILTIN_PALETTES.find((p) => p.id === 'amiga');
  if (id === 'nes-64') return BUILTIN_PALETTES.find((p) => p.id === 'nes');
  if (id === 'sms-64') return BUILTIN_PALETTES.find((p) => p.id === 'sms');
  if (id === 'vga-256') return BUILTIN_PALETTES.find((p) => p.id === 'vga');
  if (id === 'teletext-8') return BUILTIN_PALETTES.find((p) => p.id === 'teletext');
  if (id === 'cga-cool-4' || id === 'cga-4') return BUILTIN_PALETTES.find((p) => p.id === 'cga-cool');
  if (id === 'cga-warm-4') return BUILTIN_PALETTES.find((p) => p.id === 'cga-warm');
  if (id === 'gameboy-4') return BUILTIN_PALETTES.find((p) => p.id === 'gameboy');
  if (id === 'mono-2') return BUILTIN_PALETTES.find((p) => p.id === 'mono');
  if (id === 'c64') return BUILTIN_PALETTES.find((p) => p.id === DEFAULT_PALETTE_ID);
  return BUILTIN_PALETTES.find((p) => p.id === id);
}

export function defaultPalette(): Palette {
  return BUILTIN_PALETTES[0];
}

export function getColorName(paletteId: string, colorIndex: number): string {
  if (paletteId === 'drean16' || paletteId === 'drean-64' || paletteId === 'drean-16') {
    return DREAN_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'drean32' || paletteId === 'drean-32') {
    return DREAN_32_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === DEFAULT_PALETTE_ID || paletteId === 'c64') {
    return C64_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'zx' || paletteId === 'zx-16' || paletteId === 'zx-8') {
    return ZX_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'pico' || paletteId === 'pico-8') {
    return PICO_8_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'ega' || paletteId === 'ega-16') {
    return EGA_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'msx' || paletteId === 'msx-16') {
    return MSX_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'apple-ii' || paletteId === 'apple-ii-16') {
    return APPLE_II_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'cga-cool' || paletteId === 'cga-cool-4' || paletteId === 'cga-4') {
    return CGA_COOL_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'cga-warm' || paletteId === 'cga-warm-4') {
    return CGA_WARM_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'teletext' || paletteId === 'teletext-8') {
    return TELETEXT_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'amiga' || paletteId === 'amiga-32') {
    return AMIGA_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  if (paletteId === 'gameboy' || paletteId === 'gameboy-4') {
    return GAMEBOY_COLOR_NAMES[colorIndex] ?? `Color #${colorIndex}`;
  }
  return `Color #${colorIndex}`;
}
