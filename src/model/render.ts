import type { Graphic } from './graphic';
import type { Palette, Rgb } from './palette';

export function isDirectColorMode(graphic: Graphic, palette: Palette): boolean {
  return (
    graphic.depth === 256 ||
    graphic.bpp === 8 ||
    (1 << graphic.bpp) >= palette.colors.length
  );
}

export function slotColor(graphic: Graphic, palette: Palette, slotIndex: number): Rgb {
  if (isDirectColorMode(graphic, palette)) {
    return palette.colors[slotIndex % palette.colors.length] ?? palette.colors[0];
  }
  const palIndex = graphic.slots[slotIndex] ?? 0;
  return palette.colors[palIndex % palette.colors.length] ?? palette.colors[0];
}

export interface RenderedPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/**
 * Renders a screen's characters and cell colors to opaque RGBA, one image pixel per charset pixel.
 * Without a charset, only the cell backgrounds are drawn.
 */
export function renderScreenPixels(
  screen: Graphic,
  charset: Graphic | null,
  palette: Palette
): RenderedPixels {
  const info = screen.screenInfo();
  const cols = info?.columns ?? 0;
  const rows = info?.rows ?? 0;
  const cw = charset?.width ?? 8;
  const ch = charset?.height ?? 8;
  const width = cols * cw;
  const height = rows * ch;
  const data = new Uint8ClampedArray(width * height * 4);
  const fallback = slotColor(screen, palette, 0);

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cellColors = screen.getScreenCellColors(col, row);
      const bg = palette.colors[cellColors[0]] ?? fallback;
      const charCode = screen.getScreenChar(col, row);
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const slot = charset?.getCharPixel(charCode, x, y) ?? 0;
          const rgb = slot === 0 ? bg : (palette.colors[cellColors[slot]] ?? bg);
          const i = ((row * ch + y) * width + col * cw + x) * 4;
          data[i] = rgb.r;
          data[i + 1] = rgb.g;
          data[i + 2] = rgb.b;
          data[i + 3] = 255;
        }
      }
    }
  }
  return { width, height, data };
}

export function renderToImageData(
  graphic: Graphic,
  palette: Palette,
  bgRgb?: Rgb
): ImageData {
  const imgData = new ImageData(graphic.width, graphic.height);
  const data = imgData.data;
  const pixels = graphic.mergedPixels();

  for (let y = 0; y < graphic.height; y++) {
    for (let x = 0; x < graphic.width; x++) {
      const idx = y * graphic.width + x;
      const slotVal = pixels[idx];
      const isTransparent = graphic.transparentSlot === slotVal;

      let rgb: Rgb;
      let alpha = 255;

      if (isTransparent && bgRgb) {
        rgb = bgRgb;
      } else if (isTransparent) {
        rgb = slotColor(graphic, palette, slotVal);
        alpha = 0;
      } else {
        rgb = slotColor(graphic, palette, slotVal);
      }

      const pixelIdx = idx * 4;
      data[pixelIdx] = rgb.r;
      data[pixelIdx + 1] = rgb.g;
      data[pixelIdx + 2] = rgb.b;
      data[pixelIdx + 3] = alpha;
    }
  }

  return imgData;
}
