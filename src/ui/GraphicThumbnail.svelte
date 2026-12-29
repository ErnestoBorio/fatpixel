<script lang="ts">
  import type { Graphic, Layer } from '../model/graphic';
  import type { Palette } from '../model/palette';
  import type { Project } from '../model/project';
  import { slotColor } from '../model/render';

  let {
    graphic,
    palette,
    project,
    layer,
    revision = 0,
  } = $props<{
    graphic: Graphic;
    palette: Palette;
    project: Project;
    /** Shows only this layer instead of the whole sprite. */
    layer?: Layer;
    revision?: number;
  }>();

  let canvasElem: HTMLCanvasElement;

  function render() {
    if (!canvasElem || !graphic) return;
    const aspect = (graphic.pixelAspectRatio === '2:1' || graphic.pixelMode === 'wide') ? 2 : 1;
    const w = graphic.width;
    const h = graphic.height;

    if (graphic.isScreen()) {
      const info = graphic.screenInfo();
      const cols = info?.columns ?? 40;
      const rows = info?.rows ?? 25;
      const linkedCs = project.findCharsetForScreen(graphic);
      const cw = linkedCs?.width ?? 8;
      const ch = linkedCs?.height ?? 8;
      const screenAspect = (linkedCs?.pixelAspectRatio === '2:1' || graphic.pixelAspectRatio === '2:1') ? 2 : 1;
      const fullW = cols * cw * screenAspect;
      const fullH = rows * ch;
      const targetW = 40;
      const targetH = Math.max(16, Math.min(32, Math.round((targetW * fullH) / fullW)));
      if (canvasElem.width !== targetW || canvasElem.height !== targetH) {
        canvasElem.width = targetW;
        canvasElem.height = targetH;
      }
      const ctx = canvasElem.getContext('2d');
      if (!ctx) return;
      const bg = slotColor(graphic, palette, 0);
      ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
      ctx.fillRect(0, 0, targetW, targetH);

      const cellW = targetW / cols;
      const cellH = targetH / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cellCols = graphic.getScreenCellColors(c, r);
          const bgIdx = cellCols[0] ?? (graphic.slots[0] ?? 0);
          const cellBg = palette.colors[bgIdx] ?? bg;
          if (cellBg !== bg) {
            ctx.fillStyle = `rgb(${cellBg.r},${cellBg.g},${cellBg.b})`;
            ctx.fillRect(c * cellW, r * cellH, Math.max(1, cellW), Math.max(1, cellH));
          }
          const charCode = graphic.getScreenChar(c, r);
          if (charCode === 32 || charCode === 0) continue;
          const col1 = cellCols[1] ?? (graphic.slots[1] ?? 1);
          const rgb = palette.colors[col1] ?? cellBg;
          ctx.fillStyle = `rgb(${rgb.r},${rgb.g},${rgb.b})`;
          ctx.fillRect(c * cellW, r * cellH, Math.max(1, cellW), Math.max(1, cellH));
        }
      }
      return;
    }

    const bgValue = graphic.backgroundValue;
    const targetW = Math.round(w * aspect);
    const targetH = h;
    if (canvasElem.width !== targetW || canvasElem.height !== targetH) {
      canvasElem.width = targetW;
      canvasElem.height = targetH;
    }
    const ctx = canvasElem.getContext('2d');
    if (!ctx) return;
    const bg = slotColor(graphic, palette, bgValue);
    ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
    ctx.fillRect(0, 0, targetW, targetH);

    let displayChar = 0;
    if (graphic.isCharset()) {
      const info = graphic.charsetInfo();
      const totalChars = info?.charCount ?? 256;
      for (let c = 0; c < totalChars; c++) {
        let hasPx = false;
        for (let cy = 0; cy < h; cy++) {
          for (let cx = 0; cx < w; cx++) {
            const val = graphic.getCharPixel(c, cx, cy);
            if (val !== null && val !== bgValue) {
              hasPx = true;
              break;
            }
          }
          if (hasPx) break;
        }
        if (hasPx) {
          displayChar = c;
          break;
        }
      }
    }

    const pixels = layer ? layer.pixels : graphic.mergedPixels();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const val = graphic.isCharset()
          ? graphic.getCharPixel(displayChar, x, y)
          : pixels[y * w + x];
        if (val === null || val === bgValue) continue;
        const col = slotColor(graphic, palette, val);
        ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
        ctx.fillRect(x * aspect, y, aspect, 1);
      }
    }
  }

  $effect(() => {
    // Explicit reactive tracking:
    revision;
    palette?.id;
    if (graphic) {
      graphic.bpp;
      graphic.depth;
      graphic.pixelAspectRatio;
      graphic.pixelMode;
      graphic.slots?.join(',');
      graphic.palette?.id;
      graphic.width;
      graphic.height;
      layer?.pixels;
      graphic.screenChars;
      graphic.screenColors;
    }
    render();
  });
</script>

<canvas
  bind:this={canvasElem}
  class="thumb-canvas"
></canvas>

<style>
  .thumb-canvas {
    max-width: 26px;
    max-height: 26px;
    image-rendering: pixelated;
  }
</style>
