<script lang="ts">
  import { onMount } from 'svelte';
  import type { Graphic } from '../model/graphic';
  import type { Palette } from '../model/palette';
  import type { Project } from '../model/project';
  import type { ToolType } from '../tools';
  import {
    linePoints,
    snapLine,
    rectPoints,
    ellipsePoints,
    brushPoints,
    floodFill,
    ZOOM_LEVELS,
    type BrushShape,
    type Point,
  } from '../raster';
  import { isDirectColorMode, slotColor } from '../model/render';
  import { convertClipboardPixels, type ClipboardItem } from '../model/clipboard';
  import { getCharsetCodeInfo } from '../model/charsetCodes';
  import type { TracingImage } from '../model/graphic';
  import {
    clampTracingPlacement,
    calculateTracingScale,
  } from '../model/tracing';

  let {
    project,
    graphic,
    palette,
    projectRevision = 0,
    tool = $bindable<ToolType>('pencil'),
    brushShape,
    brushSize,
    fillMode,
    primary = $bindable(1),
    secondary = $bindable(0),
    activeCharIndex = $bindable(0),
    zoomIndex = $bindable(7),
    selectionRect = $bindable<{ x: number; y: number; w: number; h: number } | null>(null),
    floatingPaste = $bindable<{ x: number; y: number; width: number; height: number; pixels: Uint8Array; screenChars?: Uint16Array; screenColors?: Uint8Array } | null>(null),
    showGrid = true,
    isAdjustingTracing = $bindable(false),
    onSnapshot,
    onPixelChange,
    onColorChange,
    onStrokeEnd,
    onHoverChange,
    onClear,
    onTracingChange,
    onShowLayer,
  } = $props<{
    project?: Project;
    graphic?: Graphic | null;
    palette: Palette;
    projectRevision?: number;
    tool?: ToolType;
    brushShape: BrushShape;
    brushSize: number;
    fillMode: boolean;
    primary?: number;
    secondary?: number;
    activeCharIndex?: number;
    zoomIndex?: number;
    selectionRect?: { x: number; y: number; w: number; h: number } | null;
    floatingPaste?: { x: number; y: number; width: number; height: number; pixels: Uint8Array; screenChars?: Uint16Array; screenColors?: Uint8Array } | null;
    showGrid?: boolean;
    isAdjustingTracing?: boolean;
    onSnapshot?: () => void;
    onPixelChange?: () => void;
    onColorChange?: () => void;
    onStrokeEnd?: () => void;
    onHoverChange?: (hover: { x: number; y: number } | null) => void;
    onClear?: () => void;
    onTracingChange?: () => void;
    onShowLayer?: () => void;
  }>();



  let canvasElem: HTMLCanvasElement;
  let containerElem: HTMLDivElement;
  let sheetCanvasElem: HTMLCanvasElement | null = $state(null);
  let sheetWrapperElem: HTMLDivElement | null = $state(null);
  let sheetWrapperWidth = $state(0);
  let charCanvasElem: HTMLCanvasElement | null = $state(null);
  let tileCanvasElem: HTMLCanvasElement | null = $state(null);
  let preview1xCanvasElem: HTMLCanvasElement | null = $state(null);
  let preview2xCanvasElem: HTMLCanvasElement | null = $state(null);
  let preview3xCanvasElem: HTMLCanvasElement | null = $state(null);

  // Charset active character (0..255)
  let sheetHoverChar = $state<number | null>(null);
  let showFloatingPanel = $state(typeof window !== 'undefined' ? window.innerWidth >= 1200 : true);

  let offsetX = 0;
  let offsetY = 0;
  let panOffsetX = 0;
  let panOffsetY = 0;

  let isPanning = $state(false);
  let panStartX = 0;
  let panStartY = 0;
  let panStartOffsetX = 0;
  let panStartOffsetY = 0;

  let isPainting = $state(false);
  let isRightButton = false;
  let paintSlot = 0;
  let paintValue = 0;
  let lastPaintPt: Point | null = null;
  let dragShapeStart: Point | null = null;
  let previewPoints: Point[] = $state([]);
  let hoverPt: Point | null = $state(null);
  let isAltDown = $state(false);
  let isShiftDown = $state(false);
  let isSpaceDown = $state(false);
  let effectiveTool = $derived<ToolType>(
    isSpaceDown || tool === 'pan' ? 'pan' : (isAltDown ? 'eyedropper' : tool)
  );

  let wheelAccumulator = 0;

  let isSelecting = $state(false);
  let selectionStartPt: Point | null = null;
  let hasDraggedSelection = false;

  let isMovingPaste = $state(false);
  let dragPasteStartPt: Point | null = null;
  let origPasteX = 0;
  let origPasteY = 0;
  let toolBeforePaste = $state<ToolType | null>(null);
  let lastDrawingTool = $state<ToolType>(tool === 'select' ? 'pencil' : tool);
  let prevTool = tool;

  let spriteBufferCanvas: HTMLCanvasElement | null = null;

  let isDraggingTrace = $state(false);
  let isScalingTrace = $state(false);
  let dragTraceCorner = $state<'tl' | 'tr' | 'br' | 'bl'>('br');
  let traceStartMouseX = 0;
  let traceStartMouseY = 0;
  let traceStartImage = $state<TracingImage | null>(null);
  let traceSnapshotTaken = false;
  let hoveredTraceHandle = $state<'tl' | 'tr' | 'br' | 'bl' | null>(null);
  let isHoveringTraceImage = $state(false);
  let tracingCursor = $state<string>('');

  let tracingImgCache = new Map<string, HTMLImageElement>();
  function getOrLoadTracingImg(dataUrl: string): HTMLImageElement | null {
    let img = tracingImgCache.get(dataUrl);
    if (!img) {
      img = new Image();
      img.onload = () => {
        redrawMainCanvas();
      };
      img.src = dataUrl;
      tracingImgCache.set(dataUrl, img);
    }
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  function getTracingHandleAt(cx: number, cy: number): 'tl' | 'tr' | 'br' | 'bl' | null {
    if (!graphic?.tracingImage || !graphic.isSprite()) return null;
    const t = graphic.tracingImage;
    const zoom = ZOOM_LEVELS[zoomIndex];
    const pxW = zoom * drawAspect;
    const pxH = zoom;
    const sx = offsetX + t.x * pxW;
    const sy = offsetY + t.y * pxH;
    const sw = t.width * pxW;
    const sh = t.height * pxH;

    const hitRadius = 10;
    if (Math.hypot(cx - sx, cy - sy) <= hitRadius) return 'tl';
    if (Math.hypot(cx - (sx + sw), cy - sy) <= hitRadius) return 'tr';
    if (Math.hypot(cx - (sx + sw), cy - (sy + sh)) <= hitRadius) return 'br';
    if (Math.hypot(cx - sx, cy - (sy + sh)) <= hitRadius) return 'bl';
    return null;
  }

  function isInsideTracingImage(cx: number, cy: number): boolean {
    if (!graphic?.tracingImage || !graphic.isSprite()) return false;
    const t = graphic.tracingImage;
    const zoom = ZOOM_LEVELS[zoomIndex];
    const pxW = zoom * drawAspect;
    const pxH = zoom;
    const sx = offsetX + t.x * pxW;
    const sy = offsetY + t.y * pxH;
    const sw = t.width * pxW;
    const sh = t.height * pxH;
    return cx >= sx && cx <= sx + sw && cy >= sy && cy <= sy + sh;
  }

  $effect(() => {
    if (!isAdjustingTracing) {
      hoveredTraceHandle = null;
      isHoveringTraceImage = false;
      tracingCursor = '';
      if (canvasElem) {
        redrawMainCanvas();
      }
    }
  });

  $effect(() => {
    if (tool !== 'select') {
      lastDrawingTool = tool;
    }
    if (tool !== prevTool) {
      if (floatingPaste) {
        toolBeforePaste = null;
        commitFloatingPaste();
      }
      prevTool = tool;
    }
  });

  let prevCharIndex: number | undefined;
  let prevGraphic: Graphic | undefined;

  $effect(() => {
    if (
      (prevCharIndex !== undefined && activeCharIndex !== prevCharIndex) ||
      (prevGraphic !== undefined && graphic !== prevGraphic)
    ) {
      if (floatingPaste) {
        cancelFloatingPaste();
      }
    }
    if (prevGraphic !== undefined && graphic !== prevGraphic) {
      if (graphic) {
        if (graphic.zoomIndex !== undefined && (!graphic.isScreen() || graphic.zoomIndex <= 4)) {
          zoomIndex = graphic.zoomIndex;
          panOffsetX = 0;
          panOffsetY = 0;
          recalculateOffsets();
          redraw();
        } else {
          fitToWindow();
        }
      }
    }
    prevCharIndex = activeCharIndex;
    prevGraphic = graphic;
  });

  let marchOffset = $state(0);
  let animFrameId: number | null = null;

  function isInsideRect(
    pt: Point,
    rect: { x: number; y: number; width?: number; height?: number; w?: number; h?: number }
  ): boolean {
    const rw = rect.width ?? rect.w ?? 0;
    const rh = rect.height ?? rect.h ?? 0;
    return pt.x >= rect.x && pt.x < rect.x + rw && pt.y >= rect.y && pt.y < rect.y + rh;
  }

  function startMarchingAnts() {
    if (animFrameId !== null) return;
    let lastT = performance.now();
    const loop = (t: number) => {
      const dt = t - lastT;
      lastT = t;
      marchOffset = (marchOffset + dt * 0.02) % 10;
      redrawMainCanvas();
      if (selectionRect || floatingPaste) {
        animFrameId = requestAnimationFrame(loop);
      } else {
        animFrameId = null;
      }
    };
    animFrameId = requestAnimationFrame(loop);
  }

  function stopMarchingAnts() {
    if (animFrameId !== null) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  let graphicWidth = $derived.by(() => {
    projectRevision;
    return graphic?.width ?? 0;
  });
  let graphicHeight = $derived.by(() => {
    projectRevision;
    return graphic?.height ?? 0;
  });

  let isCharset = $derived(graphic ? graphic.isCharset() : false);
  let isScreen = $derived(graphic ? graphic.isScreen() : false);
  let screenInfo = $derived.by(() => {
    projectRevision;
    return graphic ? graphic.screenInfo() : null;
  });
  let linkedCharset = $derived.by(() => {
    projectRevision;
    return project && isScreen && graphic ? project.findCharsetForScreen(graphic) : null;
  });
  let availableCharsets = $derived.by(() => {
    projectRevision;
    return (project?.graphics ?? []).filter((g: Graphic) => g.isCharset());
  });
  let activeCharsetGraphic = $derived(
    isCharset ? graphic : (isScreen ? linkedCharset : null)
  );
  let effectiveCharsetInfo = $derived(activeCharsetGraphic?.charsetInfo() ?? null);
  let charsetInfo = $derived(effectiveCharsetInfo);

  let sheetCols = $derived.by(() => {
    if (!charsetInfo) return 16;
    const { charWidth, columns } = charsetInfo;
    const wide = isWide;
    const scale = 2;
    const pixelW = wide ? scale * 2 : scale;
    const cellW = charWidth * pixelW;
    const gap = 1;

    const targetCols = wide ? 8 : (columns || 16);
    const wrapperW = sheetWrapperWidth > 0 ? sheetWrapperWidth : (sheetWrapperElem?.clientWidth ?? 0);
    const availableWidth = wrapperW > 40 ? wrapperW - 20 : 273;

    const targetWidth = targetCols * (cellW + gap) + gap;
    if (targetWidth <= availableWidth) {
      return targetCols;
    }

    const fittingCols = Math.floor((availableWidth - gap) / (cellW + gap));
    return Math.max(1, Math.min(targetCols, fittingCols));
  });

  let cellCharWidth = $derived(effectiveCharsetInfo?.charWidth ?? (linkedCharset?.width ?? 8));
  let cellCharHeight = $derived(effectiveCharsetInfo?.charHeight ?? (linkedCharset?.height ?? 8));
  let cellCharAspect = $derived(
    linkedCharset
      ? (linkedCharset.pixelAspectRatio === '2:1' || linkedCharset.pixelMode === 'wide' ? 2.0 : 1.0)
      : (graphic?.pixelAspectRatio === '2:1' || graphic?.pixelMode === 'wide' ? 2.0 : 1.0)
  );

  let inspectedCharIndex = $derived(
    sheetHoverChar !== null ? sheetHoverChar : activeCharIndex
  );
  let charCodes = $derived(getCharsetCodeInfo(inspectedCharIndex));

  // Active draw bounds:
  let drawWidth = $derived(
    isScreen
      ? (screenInfo?.columns ?? 40) * cellCharWidth
      : (isCharset ? (charsetInfo?.charWidth ?? 8) : graphicWidth)
  );
  let drawHeight = $derived(
    isScreen
      ? (screenInfo?.rows ?? 25) * cellCharHeight
      : (isCharset ? (charsetInfo?.charHeight ?? 8) : graphicHeight)
  );
  let drawAspect = $derived(
    isScreen
      ? cellCharAspect
      : (graphic.pixelAspectRatio === '2:1' ? 2.0 : 1.0)
  );
  let isWide = $derived(
    isScreen
      ? cellCharAspect === 2.0
      : (graphic.pixelAspectRatio === '2:1' || graphic.pixelMode === 'wide')
  );
  let isDirect = $derived(isDirectColorMode(graphic, palette));

  // Drawing on a hidden layer would change it without showing anything, so it isn't allowed
  let hiddenLayerName = $derived.by(() => {
    projectRevision;
    return graphic?.isSprite() && !graphic.activeLayer.visible ? graphic.activeLayer.name : null;
  });

  export function zoomIn() {
    if (zoomIndex < ZOOM_LEVELS.length - 1) {
      zoomIndex++;
      centerGraphic();
    }
  }

  export function zoomOut() {
    if (zoomIndex > 0) {
      zoomIndex--;
      centerGraphic();
    }
  }

  export function centerGraphic() {
    if (!containerElem) return;
    panOffsetX = 0;
    panOffsetY = 0;
    recalculateOffsets();
    redraw();
  }

  export function getPanOffsets(): { x: number; y: number } {
    return { x: panOffsetX, y: panOffsetY };
  }

  export function commitFloatingPaste(): boolean {
    if (!floatingPaste) return false;
    pushHistory();
    let changed = false;

    if (isScreen) {
      const cols = screenInfo?.columns ?? 40;
      const rows = screenInfo?.rows ?? 25;
      const fp = floatingPaste;
      for (let ly = 0; ly < fp.height; ly++) {
        for (let lx = 0; lx < fp.width; lx++) {
          const gx = fp.x + lx;
          const gy = fp.y + ly;
          if (gx >= 0 && gx < cols && gy >= 0 && gy < rows) {
            const idx = ly * fp.width + lx;
            if (fp.screenChars) {
              const charCode = fp.screenChars[idx];
              if (graphic.setScreenChar(gx, gy, charCode)) {
                changed = true;
              }
            }
            if (fp.screenColors) {
              const colOffset = idx * graphic.depth;
              const colors: number[] = [];
              for (let s = 0; s < graphic.depth; s++) {
                colors.push(fp.screenColors[colOffset + s]);
              }
              if (graphic.setScreenCellColors(gx, gy, colors)) {
                changed = true;
              }
            }
          }
        }
      }
    } else {
      for (let ly = 0; ly < floatingPaste.height; ly++) {
        for (let lx = 0; lx < floatingPaste.width; lx++) {
          const gx = floatingPaste.x + lx;
          const gy = floatingPaste.y + ly;
          if (inDrawBounds(gx, gy)) {
            const val = floatingPaste.pixels[ly * floatingPaste.width + lx];
            if (setPixelVal(gx, gy, val)) {
              changed = true;
            }
          }
        }
      }
    }

    floatingPaste = null;
    isMovingPaste = false;
    dragPasteStartPt = null;

    if (toolBeforePaste !== null) {
      if (toolBeforePaste === 'select') {
        tool = lastDrawingTool;
      } else {
        tool = toolBeforePaste;
      }
      toolBeforePaste = null;
    }

    if (changed) {
      onPixelChange?.();
      onStrokeEnd?.();
    }
    redraw();
    return true;
  }

  export function startFloatingPaste(item: ClipboardItem): void {
    commitFloatingPaste();
    selectionRect = null;
    toolBeforePaste = tool;

    if (isScreen) {
      const cols = screenInfo?.columns ?? 40;
      const rows = screenInfo?.rows ?? 25;
      const startX = Math.floor((cols - item.width) / 2);
      const startY = Math.floor((rows - item.height) / 2);

      let screenChars: Uint16Array;
      let screenColors: Uint8Array;

      if (item.isScreen && item.screenChars && item.screenColors) {
        screenChars = new Uint16Array(item.screenChars);
        if (item.depth === graphic.depth) {
          screenColors = new Uint8Array(item.screenColors);
        } else {
          const totalCells = item.width * item.height;
          screenColors = new Uint8Array(totalCells * graphic.depth);
          for (let i = 0; i < totalCells; i++) {
            for (let s = 0; s < graphic.depth; s++) {
              screenColors[i * graphic.depth + s] = item.screenColors[i * item.depth + (s % item.depth)];
            }
          }
        }
      } else {
        const totalCells = item.width * item.height;
        screenChars = new Uint16Array(totalCells);
        screenColors = new Uint8Array(totalCells * graphic.depth);
        for (let i = 0; i < totalCells; i++) {
          screenChars[i] = item.pixels[i];
          for (let s = 0; s < graphic.depth; s++) {
            screenColors[i * graphic.depth + s] = graphic.slots[s] ?? s;
          }
        }
      }

      floatingPaste = {
        x: startX,
        y: startY,
        width: item.width,
        height: item.height,
        pixels: item.pixels,
        screenChars,
        screenColors,
      };
    } else {
      const targetW = drawWidth;
      const targetH = drawHeight;
      const startX = Math.floor((targetW - item.width) / 2);
      const startY = Math.floor((targetH - item.height) / 2);

      const convertedPixels = convertClipboardPixels(item, graphic, palette);

      floatingPaste = {
        x: startX,
        y: startY,
        width: item.width,
        height: item.height,
        pixels: convertedPixels,
      };
    }
    redraw();
  }

  export function cancelFloatingPaste(): boolean {
    if (!floatingPaste) return false;
    floatingPaste = null;
    isMovingPaste = false;
    dragPasteStartPt = null;

    if (toolBeforePaste !== null) {
      if (toolBeforePaste === 'select') {
        tool = lastDrawingTool;
      } else {
        tool = toolBeforePaste;
      }
      toolBeforePaste = null;
    }

    redraw();
    return true;
  }

  export function deleteSelection(): boolean {
    if (!selectionRect || hiddenLayerName !== null) return false;
    pushHistory();
    let changed = false;
    for (let ly = 0; ly < selectionRect.h; ly++) {
      for (let lx = 0; lx < selectionRect.w; lx++) {
        const gx = selectionRect.x + lx;
        const gy = selectionRect.y + ly;
        if (inDrawBounds(gx, gy)) {
          if (isScreen) {
            graphic.setScreenChar(gx, gy, 32);
            const bgIdx = isDirect ? secondary : (graphic.slots[0] ?? 0);
            graphic.setScreenCellColors(gx, gy, Array.from({ length: graphic.depth }, () => bgIdx));
            changed = true;
          } else if (setPixelVal(gx, gy, graphic.backgroundValue)) {
            changed = true;
          }
        }
      }
    }
    if (changed) {
      onPixelChange?.();
      onStrokeEnd?.();
    }
    redraw();
    return true;
  }

  export function deselect(): void {
    commitFloatingPaste();
    selectionRect = null;
    redraw();
  }

  export function getSelection(): { x: number; y: number; w: number; h: number } | null {
    return selectionRect;
  }

  export function setSelection(rect: { x: number; y: number; w: number; h: number } | null): void {
    selectionRect = rect;
    redraw();
  }

  export function hasFloatingPaste(): boolean {
    return floatingPaste !== null;
  }

  export function hasSelection(): boolean {
    return selectionRect !== null;
  }

  export function fitToWindow() {
    if (!containerElem) return;
    panOffsetX = 0;
    panOffsetY = 0;
    let sidePanelW = 0;
    if (showFloatingPanel && containerElem.clientWidth >= 900) {
      sidePanelW = (isCharset || isScreen) ? 310 : 250;
    }
    const cw = Math.max(100, containerElem.clientWidth - sidePanelW - 30);
    const ch = Math.max(100, containerElem.clientHeight - 80);
    const gw = drawWidth * drawAspect;
    const gh = drawHeight;

    let bestIdx = 0;
    for (let i = ZOOM_LEVELS.length - 1; i >= 0; i--) {
      const z = ZOOM_LEVELS[i];
      if (gw * z <= cw && gh * z <= ch) {
        bestIdx = i;
        break;
      }
    }
    // For screens, fit comfortably to container (up to 4x, bestIdx)
    const maxZoomCap = isScreen ? Math.min(bestIdx, 4) : (isCharset ? 9 : 7);
    zoomIndex = Math.min(bestIdx, maxZoomCap);
    if (graphic) {
      graphic.zoomIndex = zoomIndex;
    }
    recalculateOffsets();
    redraw();
  }

  export function recalculateOffsets() {
    if (!containerElem || !graphic) return;
    const zoom = ZOOM_LEVELS[zoomIndex];
    const pxW = zoom * drawAspect;
    const pxH = zoom;
    const imgW = drawWidth * pxW;
    const imgH = drawHeight * pxH;

    // Account for side panel on the right only if shown AND container has enough room
    let sidePanelW = 0;
    if (showFloatingPanel && containerElem.clientWidth >= (imgW + ((isCharset || isScreen) ? 310 : 250) + 50)) {
      sidePanelW = (isCharset || isScreen) ? 310 : 250;
    }
    const availableW = containerElem.clientWidth - sidePanelW;
    offsetX = Math.round((availableW - imgW) / 2) + panOffsetX;
    offsetY = Math.round((containerElem.clientHeight - imgH) / 2) + panOffsetY;

    // Guard against artwork being forced offscreen when not manually panning
    if (panOffsetX === 0 && (offsetX < 12 || (offsetX + imgW > containerElem.clientWidth && availableW < imgW))) {
      offsetX = Math.max(12, Math.round((containerElem.clientWidth - imgW) / 2));
    }
    if (panOffsetY === 0 && (offsetY < 12 || (offsetY + imgH > containerElem.clientHeight && containerElem.clientHeight < imgH))) {
      offsetY = Math.max(12, Math.round((containerElem.clientHeight - imgH) / 2));
    }
  }

  function stepZoom(delta: number) {
    const newIdx = Math.max(0, Math.min(ZOOM_LEVELS.length - 1, zoomIndex + delta));
    if (newIdx !== zoomIndex) {
      zoomIndex = newIdx;
      recalculateOffsets();
      redraw();
    }
  }

  function screenToPixel(sx: number, sy: number): Point {
    const zoom = ZOOM_LEVELS[zoomIndex];
    const pxW = zoom * drawAspect;
    const pxH = zoom;
    if (isScreen) {
      const cellW = cellCharWidth * pxW;
      const cellH = cellCharHeight * pxH;
      return {
        x: Math.floor((sx - offsetX) / cellW),
        y: Math.floor((sy - offsetY) / cellH),
      };
    }
    return {
      x: Math.floor((sx - offsetX) / pxW),
      y: Math.floor((sy - offsetY) / pxH),
    };
  }

  function inDrawBounds(x: number, y: number): boolean {
    if (isScreen) {
      const cols = screenInfo?.columns ?? 40;
      const rows = screenInfo?.rows ?? 25;
      return x >= 0 && y >= 0 && x < cols && y < rows;
    }
    return x >= 0 && y >= 0 && x < drawWidth && y < drawHeight;
  }

  function getPixelVal(x: number, y: number): number | null {
    if (!inDrawBounds(x, y)) return null;
    if (isCharset) {
      return graphic.getCharPixel(activeCharIndex, x, y);
    }
    return graphic.get(x, y);
  }

  /** What is seen at a position: for sprites, all visible layers combined. */
  function getVisibleVal(x: number, y: number): number | null {
    return graphic.isSprite() ? graphic.getMerged(x, y) : getPixelVal(x, y);
  }

  /**
   * The sprite as it currently looks, with the floating paste and the shape being dragged placed
   * on the active layer, so that higher layers cover them.
   */
  function spriteDisplayPixels(): Uint8Array {
    if (!floatingPaste && previewPoints.length === 0) return graphic.mergedPixels();
    const active = graphic.clonePixels();
    if (floatingPaste) {
      for (let ly = 0; ly < floatingPaste.height; ly++) {
        for (let lx = 0; lx < floatingPaste.width; lx++) {
          const gx = floatingPaste.x + lx;
          const gy = floatingPaste.y + ly;
          const val = floatingPaste.pixels[ly * floatingPaste.width + lx];
          if (inDrawBounds(gx, gy) && val !== graphic.transparentSlot) {
            active[gy * graphic.width + gx] = val;
          }
        }
      }
    }
    for (const pt of previewPoints) {
      if (inDrawBounds(pt.x, pt.y)) active[pt.y * graphic.width + pt.x] = paintValue;
    }
    return graphic.mergedPixels(active);
  }

  function setPixelVal(x: number, y: number, val: number): boolean {
    if (!inDrawBounds(x, y)) return false;
    if (isCharset) {
      return graphic.setCharPixel(activeCharIndex, x, y, val);
    }
    return graphic.set(x, y, val);
  }

  function getEffectivePaintValue(button: number): number {
    // Right button
    if (button === 2) {
      if (isDirect) {
        return secondary;
      }
      return 0; // In slotted mode, right button paints slot 0 (BG)
    }

    // Left button:
    if (isDirect) {
      return primary;
    }
    if (graphic.depth === 2) {
      // In 1bpp slotted mode, slot 0 is strictly for right-button, primary must be slot 1
      return 1;
    }
    if (graphic.depth === 4) {
      if (isShiftDown) return 2; // Slot 2 (Main)
      if (isAltDown) return 3;   // Slot 3 (Multicolor 2)
      return primary;
    }
    return primary;
  }

  export function redraw() {
    if (!graphic) return;
    redrawMainCanvas();
    if (isCharset || isScreen) {
      redrawSheetCanvas();
      redrawTilePreview();
    } else {
      redrawSpritePreviews();
    }
  }

  function redrawMainCanvas() {
    if (!canvasElem || !containerElem) return;
    const ctx = canvasElem.getContext('2d');
    if (!ctx) return;

    const width = containerElem.clientWidth;
    const height = containerElem.clientHeight;
    if (canvasElem.width !== width || canvasElem.height !== height) {
      canvasElem.width = width;
      canvasElem.height = height;
    }

    recalculateOffsets();

    // Background of viewport
    ctx.fillStyle = '#18181e';
    ctx.fillRect(0, 0, width, height);

    const zoom = ZOOM_LEVELS[zoomIndex];
    const pxW = zoom * drawAspect;
    const pxH = zoom;

    const imgW = drawWidth * pxW;
    const imgH = drawHeight * pxH;

    const hasTracing = graphic.isSprite() && Boolean(graphic.tracingImage);
    const tracing = hasTracing ? graphic.tracingImage! : null;

    if (tracing) {
      const imgElem = getOrLoadTracingImg(tracing.dataUrl);
      if (imgElem) {
        const tx = offsetX + tracing.x * pxW;
        const ty = offsetY + tracing.y * pxH;
        const tw = tracing.width * pxW;
        const th = tracing.height * pxH;
        ctx.save();
        ctx.drawImage(imgElem, tx, ty, tw, th);
        ctx.restore();
      }
    }

    // Drawing background: the transparent color, or slot 0 (00 BG)
    const bg = slotColor(graphic, palette, graphic.backgroundValue);

    if (isScreen) {
      ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
      ctx.fillRect(offsetX, offsetY, imgW, imgH);
      const cols = screenInfo?.columns ?? 40;
      const rows = screenInfo?.rows ?? 25;
      const cw = cellCharWidth;
      const ch = cellCharHeight;
      const cellW = cw * pxW;
      const cellH = ch * pxH;

      const cs = linkedCharset;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          let charCode = graphic.getScreenChar(c, r);
          let cellColors = graphic.getScreenCellColors(c, r);

          if (floatingPaste?.screenChars && floatingPaste?.screenColors) {
            const pasteLx = c - floatingPaste.x;
            const pasteLy = r - floatingPaste.y;
            if (
              pasteLx >= 0 &&
              pasteLx < floatingPaste.width &&
              pasteLy >= 0 &&
              pasteLy < floatingPaste.height
            ) {
              const pasteIdx = pasteLy * floatingPaste.width + pasteLx;
              charCode = floatingPaste.screenChars[pasteIdx];
              const depth = graphic.depth;
              const colOffset = pasteIdx * depth;
              const pastedCellCols: number[] = [];
              for (let s = 0; s < depth; s++) {
                pastedCellCols.push(floatingPaste.screenColors[colOffset + s]);
              }
              cellColors = pastedCellCols;
            }
          }

          const cellX = offsetX + c * cellW;
          const cellY = offsetY + r * cellH;

          // Fill cell background (slot 0)
          const bgColIdx = cellColors[0] ?? 0;
          const bgCol = palette.colors[bgColIdx] ?? bg;
          ctx.fillStyle = `rgb(${bgCol.r},${bgCol.g},${bgCol.b})`;
          ctx.fillRect(cellX, cellY, cellW, cellH);

          if (cs) {
            for (let cy = 0; cy < ch; cy++) {
              for (let cx = 0; cx < cw; cx++) {
                const pixelSlot = cs.getCharPixel(charCode, cx, cy) ?? 0;
                if (pixelSlot === 0) continue;
                const colIdx = cellColors[pixelSlot] ?? bgColIdx;
                const col = palette.colors[colIdx] ?? bgCol;
                ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
                ctx.fillRect(cellX + cx * pxW, cellY + cy * pxH, pxW, pxH);
              }
            }
          }
        }
      }

      // Cell Grid (draw grid between character cells if showGrid)
      if (showGrid) {
        ctx.save();
        ctx.globalCompositeOperation = 'difference';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let c = 1; c < cols; c++) {
          const sx = Math.floor(offsetX + c * cellW) + 0.5;
          ctx.moveTo(sx, offsetY);
          ctx.lineTo(sx, offsetY + imgH);
        }
        for (let r = 1; r < rows; r++) {
          const sy = Math.floor(offsetY + r * cellH) + 0.5;
          ctx.moveTo(offsetX, sy);
          ctx.lineTo(offsetX + imgW, sy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Border around screen
      ctx.strokeStyle = 'rgba(80, 180, 255, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(offsetX - 0.5, offsetY - 0.5, imgW + 1, imgH + 1);

      // Marching Ants for selection or floating paste layer
      const activeBox = floatingPaste
        ? { x: floatingPaste.x, y: floatingPaste.y, w: floatingPaste.width, h: floatingPaste.height }
        : selectionRect;

      if (activeBox) {
        const rx = offsetX + activeBox.x * cellW;
        const ry = offsetY + activeBox.y * cellH;
        const rw = activeBox.w * cellW;
        const rh = activeBox.h * cellH;

        ctx.save();
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = -marchOffset;
        ctx.strokeStyle = '#000000';
        ctx.strokeRect(rx - 0.5, ry - 0.5, rw + 1, rh + 1);
        ctx.lineDashOffset = -marchOffset + 5;
        ctx.strokeStyle = '#ffffff';
        ctx.strokeRect(rx - 0.5, ry - 0.5, rw + 1, rh + 1);
        ctx.restore();
      }

      // Hover footprint for cell
      if (
        hoverPt &&
        inDrawBounds(hoverPt.x, hoverPt.y) &&
        !isPanning &&
        effectiveTool !== 'pan'
      ) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(offsetX + hoverPt.x * cellW, offsetY + hoverPt.y * cellH, cellW, cellH);
      }

      return;
    }

    const spritePixels = graphic.isSprite() ? spriteDisplayPixels() : null;
    const displayVal = (x: number, y: number) =>
      spritePixels ? spritePixels[y * graphic.width + x] : getPixelVal(x, y);

    if (tracing) {
      if (!spriteBufferCanvas) {
        spriteBufferCanvas = document.createElement('canvas');
      }
      if (spriteBufferCanvas.width !== imgW || spriteBufferCanvas.height !== imgH) {
        spriteBufferCanvas.width = imgW;
        spriteBufferCanvas.height = imgH;
      }
      const bCtx = spriteBufferCanvas.getContext('2d');
      if (bCtx) {
        bCtx.clearRect(0, 0, imgW, imgH);
        bCtx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
        bCtx.fillRect(0, 0, imgW, imgH);

        for (let y = 0; y < drawHeight; y++) {
          for (let x = 0; x < drawWidth; x++) {
            const val = displayVal(x, y);
            if (val === null || graphic.transparentSlot === val) continue;
            const col = slotColor(graphic, palette, val);
            bCtx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
            bCtx.fillRect(x * pxW, y * pxH, pxW, pxH);
          }
        }

        ctx.save();
        ctx.globalAlpha = tracing.opacity;
        ctx.drawImage(spriteBufferCanvas, offsetX, offsetY);
        ctx.restore();
      }
    } else {
      ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
      ctx.fillRect(offsetX, offsetY, imgW, imgH);

      // Render pixels for Sprite or Charset
      for (let y = 0; y < drawHeight; y++) {
        for (let x = 0; x < drawWidth; x++) {
          const val = displayVal(x, y);
          if (val === null || graphic.transparentSlot === val) continue;
          const col = slotColor(graphic, palette, val);
          ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
          ctx.fillRect(offsetX + x * pxW, offsetY + y * pxH, pxW, pxH);
        }
      }

      // Floating paste layer (sprites already include it in their layers)
      if (floatingPaste && !spritePixels) {
        for (let ly = 0; ly < floatingPaste.height; ly++) {
          for (let lx = 0; lx < floatingPaste.width; lx++) {
            const gx = floatingPaste.x + lx;
            const gy = floatingPaste.y + ly;
            if (!inDrawBounds(gx, gy)) continue;
            const val = floatingPaste.pixels[ly * floatingPaste.width + lx];
            if (val === null || graphic.transparentSlot === val) continue;
            const col = slotColor(graphic, palette, val);
            ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
            ctx.fillRect(offsetX + gx * pxW, offsetY + gy * pxH, pxW, pxH);
          }
        }
      }

      // Geometry preview layer (Line, Rect, Ellipse)
      if (previewPoints.length > 0 && !spritePixels) {
        const col = slotColor(graphic, palette, paintValue);
        ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
        for (const pt of previewPoints) {
          if (inDrawBounds(pt.x, pt.y)) {
            ctx.fillRect(offsetX + pt.x * pxW, offsetY + pt.y * pxH, pxW, pxH);
          }
        }
      }
    }

    // Pixel Grid: Subtle, faded difference mixing so grid lines are discernible
    // across all background/pixel colors without distracting from the artwork
    if (showGrid && zoom >= 2) {
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      const gridAlpha = zoom <= 3 ? 0.06 : (zoom <= 6 ? 0.09 : 0.12);
      ctx.strokeStyle = `rgba(255, 255, 255, ${gridAlpha})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      // Only draw internal pixel dividers so outer frame border remains crisp
      for (let x = 1; x < drawWidth; x++) {
        const sx = Math.floor(offsetX + x * pxW) + 0.5;
        ctx.moveTo(sx, offsetY);
        ctx.lineTo(sx, offsetY + imgH);
      }
      for (let y = 1; y < drawHeight; y++) {
        const sy = Math.floor(offsetY + y * pxH) + 0.5;
        ctx.moveTo(offsetX, sy);
        ctx.lineTo(offsetX + imgW, sy);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Border around graphic/character frame
    ctx.strokeStyle = isCharset
      ? 'rgba(80, 160, 255, 0.6)'
      : tracing
      ? 'rgba(255, 255, 255, 0.85)'
      : 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = tracing ? 2 : 1.5;
    ctx.strokeRect(offsetX - 0.5, offsetY - 0.5, imgW + 1, imgH + 1);

    // Tracing overlay handles when adjusting
    if (isAdjustingTracing && tracing) {
      const tx = offsetX + tracing.x * pxW;
      const ty = offsetY + tracing.y * pxH;
      const tw = tracing.width * pxW;
      const th = tracing.height * pxH;

      ctx.save();
      // Outer bounding box of tracing image
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(tx - 0.5, ty - 0.5, tw + 1, th + 1);

      // Corner handles
      const corners = [
        { id: 'tl', x: tx, y: ty },
        { id: 'tr', x: tx + tw, y: ty },
        { id: 'br', x: tx + tw, y: ty + th },
        { id: 'bl', x: tx, y: ty + th },
      ];

      ctx.setLineDash([]);
      for (const c of corners) {
        const isHovered = hoveredTraceHandle === c.id;
        ctx.fillStyle = isHovered ? '#38bdf8' : '#ffffff';
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.fillRect(c.x - 5, c.y - 5, 10, 10);
        ctx.strokeRect(c.x - 5, c.y - 5, 10, 10);
      }
      ctx.restore();
    }

    // Marching Ants for selection or floating paste layer
    const activeBox = floatingPaste
      ? { x: floatingPaste.x, y: floatingPaste.y, w: floatingPaste.width, h: floatingPaste.height }
      : selectionRect;

    if (activeBox) {
      const rx = offsetX + activeBox.x * pxW;
      const ry = offsetY + activeBox.y * pxH;
      const rw = activeBox.w * pxW;
      const rh = activeBox.h * pxH;

      ctx.save();
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);

      // Outer black dashed line
      ctx.lineDashOffset = -marchOffset;
      ctx.strokeStyle = '#000000';
      ctx.strokeRect(rx - 0.5, ry - 0.5, rw + 1, rh + 1);

      // Inner white dashed line
      ctx.lineDashOffset = -marchOffset + 5;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(rx - 0.5, ry - 0.5, rw + 1, rh + 1);

      ctx.restore();
    }

    // Hover footprint cursor
    if (
      hoverPt &&
      inDrawBounds(hoverPt.x, hoverPt.y) &&
      !isPanning &&
      effectiveTool !== 'pan' &&
      effectiveTool !== 'select' &&
      !isAdjustingTracing
    ) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.5;
      if (effectiveTool === 'pencil') {
        const pts = brushPoints(brushShape, brushSize, hoverPt.x, hoverPt.y);
        for (const pt of pts) {
          if (inDrawBounds(pt.x, pt.y)) {
            ctx.strokeRect(offsetX + pt.x * pxW, offsetY + pt.y * pxH, pxW, pxH);
          }
        }
      } else {
        ctx.strokeRect(offsetX + hoverPt.x * pxW, offsetY + hoverPt.y * pxH, pxW, pxH);
      }
    }
  }

  function redrawSheetCanvas() {
    const cs = activeCharsetGraphic;
    if (!sheetCanvasElem || !cs || !charsetInfo) return;

    const { charWidth, charHeight, charCount } = charsetInfo;
    const wide = isWide;
    const rows = Math.ceil(charCount / sheetCols);
    const scale = 2; // 2x scale for clear display
    const pixelW = wide ? scale * 2 : scale;
    const pixelH = scale;
    const cellW = charWidth * pixelW;
    const cellH = charHeight * pixelH;
    const gap = 1; // 1 virtual pixel separation

    const totalW = sheetCols * (cellW + gap) + gap;
    const totalH = rows * (cellH + gap) + gap;

    if (sheetCanvasElem.width !== totalW || sheetCanvasElem.height !== totalH) {
      sheetCanvasElem.width = totalW;
      sheetCanvasElem.height = totalH;
    }

    const ctx = sheetCanvasElem.getContext('2d');
    if (!ctx) return;

    // Grid separator background
    ctx.fillStyle = '#262833';
    ctx.fillRect(0, 0, totalW, totalH);

    const bgRgb = isScreen
      ? (isDirect ? (palette.colors[secondary % palette.colors.length] ?? palette.colors[0]) : slotColor(graphic, palette, 0))
      : slotColor(cs, palette, 0);

    for (let c = 0; c < charCount; c++) {
      const col = c % sheetCols;
      const row = Math.floor(c / sheetCols);
      const cx = gap + col * (cellW + gap);
      const cy = gap + row * (cellH + gap);

      // Character cell background
      ctx.fillStyle = `rgb(${bgRgb.r},${bgRgb.g},${bgRgb.b})`;
      ctx.fillRect(cx, cy, cellW, cellH);

      // Render character pixels
      for (let ly = 0; ly < charHeight; ly++) {
        for (let lx = 0; lx < charWidth; lx++) {
          const val = cs.getCharPixel(c, lx, ly);
          if (val === null || val === 0 || cs.transparentSlot === val) continue;
          let colRgb: { r: number; g: number; b: number };
          if (isScreen) {
            if (val === 1) {
              const fgSlot = graphic.depth === 2 ? 1 : (primary < graphic.depth && primary !== 0 ? primary : 1);
              colRgb = isDirect ? (palette.colors[primary % palette.colors.length] ?? palette.colors[1]) : slotColor(graphic, palette, fgSlot);
            } else {
              colRgb = slotColor(graphic, palette, val);
            }
          } else {
            colRgb = slotColor(cs, palette, val);
          }
          ctx.fillStyle = `rgb(${colRgb.r},${colRgb.g},${colRgb.b})`;
          ctx.fillRect(cx + lx * pixelW, cy + ly * pixelH, pixelW, pixelH);
        }
      }
    }

    // Hover character highlight (drawn over background, under active highlight)
    if (
      sheetHoverChar !== null &&
      sheetHoverChar >= 0 &&
      sheetHoverChar < charCount &&
      sheetHoverChar !== activeCharIndex
    ) {
      const hCol = sheetHoverChar % sheetCols;
      const hRow = Math.floor(sheetHoverChar / sheetCols);
      const hx = gap + hCol * (cellW + gap);
      const hy = gap + hRow * (cellH + gap);

      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
      ctx.lineWidth = 1;
      ctx.strokeRect(hx - 0.5, hy - 0.5, cellW + 1, cellH + 1);
      ctx.restore();
    }

    // Active character highlight (rectangular frame over all cells)
    if (activeCharIndex >= 0 && activeCharIndex < charCount) {
      const aCol = activeCharIndex % sheetCols;
      const aRow = Math.floor(activeCharIndex / sheetCols);
      const ax = gap + aCol * (cellW + gap);
      const ay = gap + aRow * (cellH + gap);

      ctx.save();
      ctx.strokeStyle = '#00d2ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(ax, ay, cellW, cellH);
      ctx.restore();
    }
  }

  function initCharCanvas(node: HTMLCanvasElement) {
    charCanvasElem = node;
    redrawTilePreview();
  }

  function initTileCanvas(node: HTMLCanvasElement) {
    tileCanvasElem = node;
    redrawTilePreview();
  }

  function redrawTilePreview() {
    const cs = activeCharsetGraphic;
    if (!cs || !charsetInfo) return;

    const { charWidth, charHeight } = charsetInfo;
    const aspect = isWide ? 2 : 1;
    const tileScale = 2;

    const bg = isScreen
      ? (isDirect ? (palette.colors[secondary % palette.colors.length] ?? palette.colors[0]) : slotColor(graphic, palette, 0))
      : slotColor(cs, palette, 0);

    // Cache current character's pixels
    const charPixels = new Array(charWidth * charHeight);
    for (let ly = 0; ly < charHeight; ly++) {
      for (let lx = 0; lx < charWidth; lx++) {
        charPixels[ly * charWidth + lx] = cs.getCharPixel(activeCharIndex, lx, ly);
      }
    }

    if (floatingPaste) {
      for (let ly = 0; ly < floatingPaste.height; ly++) {
        for (let lx = 0; lx < floatingPaste.width; lx++) {
          const gx = floatingPaste.x + lx;
          const gy = floatingPaste.y + ly;
          if (gx >= 0 && gy >= 0 && gx < charWidth && gy < charHeight) {
            charPixels[gy * charWidth + gx] = floatingPaste.pixels[ly * floatingPaste.width + lx];
          }
        }
      }
    }

    // 1. Single character preview (to the left of the tiling view)
    if (charCanvasElem) {
      const charPad = 2; // Background padding in character pixels around the glyph
      const padX = charPad * aspect * tileScale;
      const padY = charPad * tileScale;
      const charW = (charWidth + charPad * 2) * aspect * tileScale;
      const charH = (charHeight + charPad * 2) * tileScale;
      if (charCanvasElem.width !== charW || charCanvasElem.height !== charH) {
        charCanvasElem.width = charW;
        charCanvasElem.height = charH;
      }
      const charCtx = charCanvasElem.getContext('2d');
      if (charCtx) {
        charCtx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
        charCtx.fillRect(0, 0, charW, charH);

        for (let ly = 0; ly < charHeight; ly++) {
          for (let lx = 0; lx < charWidth; lx++) {
            const val = charPixels[ly * charWidth + lx];
            if (val === null || val === 0 || cs.transparentSlot === val) continue;
            let col: { r: number; g: number; b: number };
            if (isScreen) {
              if (val === 1) {
                const fgSlot = graphic.depth === 2 ? 1 : (primary < graphic.depth && primary !== 0 ? primary : 1);
                col = isDirect ? (palette.colors[primary % palette.colors.length] ?? palette.colors[1]) : slotColor(graphic, palette, fgSlot);
              } else {
                col = slotColor(graphic, palette, val);
              }
            } else {
              col = slotColor(cs, palette, val);
            }
            charCtx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
            charCtx.fillRect(
              padX + lx * aspect * tileScale,
              padY + ly * tileScale,
              aspect * tileScale,
              tileScale
            );
          }
        }
      }
    }

    // 2. 5x5 Tiling preview (to the right)
    if (tileCanvasElem) {
      const matrixCols = 5;
      const matrixRows = 5;
      const tileW = charWidth * aspect * tileScale;
      const tileH = charHeight * tileScale;
      const totalW = matrixCols * tileW;
      const totalH = matrixRows * tileH;

      if (tileCanvasElem.width !== totalW || tileCanvasElem.height !== totalH) {
        tileCanvasElem.width = totalW;
        tileCanvasElem.height = totalH;
      }

      const ctx = tileCanvasElem.getContext('2d');
      if (ctx) {
        ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
        ctx.fillRect(0, 0, totalW, totalH);

        // Render 5x5 matrix of activeCharIndex
        for (let tr = 0; tr < matrixRows; tr++) {
          for (let tc = 0; tc < matrixCols; tc++) {
            const originX = tc * tileW;
            const originY = tr * tileH;

            for (let ly = 0; ly < charHeight; ly++) {
              for (let lx = 0; lx < charWidth; lx++) {
                const val = charPixels[ly * charWidth + lx];
                if (val === null || val === 0 || cs.transparentSlot === val) continue;
                let col: { r: number; g: number; b: number };
                if (isScreen) {
                  if (val === 1) {
                    const fgSlot = graphic.depth === 2 ? 1 : (primary < graphic.depth && primary !== 0 ? primary : 1);
                    col = isDirect ? (palette.colors[primary % palette.colors.length] ?? palette.colors[1]) : slotColor(graphic, palette, fgSlot);
                  } else {
                    col = slotColor(graphic, palette, val);
                  }
                } else {
                  col = slotColor(cs, palette, val);
                }
                ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
                ctx.fillRect(
                  originX + lx * aspect * tileScale,
                  originY + ly * tileScale,
                  aspect * tileScale,
                  tileScale
                );
              }
            }
          }
        }
      }
    }
  }

  function redrawSpritePreviews() {
    if (isCharset || isScreen) return;

    const w = graphic.width;
    const h = graphic.height;
    const aspect = graphic.pixelMode === 'wide' ? 2 : 1;
    const bgValue = graphic.backgroundValue;
    const bg = slotColor(graphic, palette, bgValue);
    const bgCss = `rgb(${bg.r},${bg.g},${bg.b})`;
    const pixels = spriteDisplayPixels();

    // 1x Preview (1:1 pixels)
    if (preview1xCanvasElem) {
      const targetW = Math.round(w * aspect);
      const targetH = h;
      if (preview1xCanvasElem.width !== targetW || preview1xCanvasElem.height !== targetH) {
        preview1xCanvasElem.width = targetW;
        preview1xCanvasElem.height = targetH;
      }
      const ctx1 = preview1xCanvasElem.getContext('2d');
      if (ctx1) {
        ctx1.fillStyle = bgCss;
        ctx1.fillRect(0, 0, targetW, targetH);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const val = pixels[y * w + x];
            if (val === bgValue) continue;
            const col = slotColor(graphic, palette, val);
            ctx1.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
            ctx1.fillRect(x * aspect, y, aspect, 1);
          }
        }
      }
    }

    // 2x Preview (2x zoom)
    if (preview2xCanvasElem) {
      const targetW = Math.round(w * aspect * 2);
      const targetH = h * 2;
      if (preview2xCanvasElem.width !== targetW || preview2xCanvasElem.height !== targetH) {
        preview2xCanvasElem.width = targetW;
        preview2xCanvasElem.height = targetH;
      }
      const ctx2 = preview2xCanvasElem.getContext('2d');
      if (ctx2) {
        ctx2.fillStyle = bgCss;
        ctx2.fillRect(0, 0, targetW, targetH);
        if (preview1xCanvasElem && ctx2.drawImage) {
          ctx2.imageSmoothingEnabled = false;
          ctx2.drawImage(preview1xCanvasElem, 0, 0, targetW, targetH);
        } else {
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const val = pixels[y * w + x];
              if (val === bgValue) continue;
              const col = slotColor(graphic, palette, val);
              ctx2.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
              ctx2.fillRect(x * aspect * 2, y * 2, aspect * 2, 2);
            }
          }
        }
      }
    }

    // 3x Preview (3x zoom)
    if (preview3xCanvasElem) {
      const targetW = Math.round(w * aspect * 3);
      const targetH = h * 3;
      if (preview3xCanvasElem.width !== targetW || preview3xCanvasElem.height !== targetH) {
        preview3xCanvasElem.width = targetW;
        preview3xCanvasElem.height = targetH;
      }
      const ctx3 = preview3xCanvasElem.getContext('2d');
      if (ctx3) {
        ctx3.fillStyle = bgCss;
        ctx3.fillRect(0, 0, targetW, targetH);
        if (preview1xCanvasElem && ctx3.drawImage) {
          ctx3.imageSmoothingEnabled = false;
          ctx3.drawImage(preview1xCanvasElem, 0, 0, targetW, targetH);
        } else {
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const val = pixels[y * w + x];
              if (val === bgValue) continue;
              const col = slotColor(graphic, palette, val);
              ctx3.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
              ctx3.fillRect(x * aspect * 3, y * 3, aspect * 3, 3);
            }
          }
        }
      }
    }

    // Center all previews on the center of the visible region of the sprite in the main canvas
    let shiftX = 0;
    let shiftY = 0;
    if (containerElem && containerElem.clientWidth > 0 && containerElem.clientHeight > 0) {
      const zoom = ZOOM_LEVELS[zoomIndex];
      const pxW = zoom * aspect;
      const pxH = zoom;
      const imgW = w * pxW;
      const imgH = h * pxH;

      const viewLeft = 0;
      const viewRight =
        showFloatingPanel && containerElem.clientWidth > 300
          ? containerElem.clientWidth - 249
          : containerElem.clientWidth;
      const viewTop = 0;
      const viewBottom = containerElem.clientHeight;

      const visLeft = Math.max(offsetX, viewLeft);
      const visRight = Math.min(offsetX + imgW, viewRight);
      const visTop = Math.max(offsetY, viewTop);
      const visBottom = Math.min(offsetY + imgH, viewBottom);

      const screenCenterX =
        visLeft < visRight ? (visLeft + visRight) / 2 : (viewLeft + viewRight) / 2;
      const screenCenterY =
        visTop < visBottom ? (visTop + visBottom) / 2 : (viewTop + viewBottom) / 2;

      const visibleCenterSpriteX = Math.max(0, Math.min(w, (screenCenterX - offsetX) / pxW));
      const visibleCenterSpriteY = Math.max(0, Math.min(h, (screenCenterY - offsetY) / pxH));

      shiftX = w / 2 - visibleCenterSpriteX;
      shiftY = h / 2 - visibleCenterSpriteY;
    }

    // A preview that already shows the whole sprite stays put, so shifting never clips it
    const shiftPreview = (elem: HTMLCanvasElement | null, scale: number) => {
      if (!elem) return;
      const viewport = elem.parentElement;
      const fitsX = viewport !== null && w * aspect * scale <= viewport.clientWidth;
      const fitsY = viewport !== null && h * scale <= viewport.clientHeight;
      const x = fitsX ? 0 : Math.round(shiftX * aspect * scale);
      const y = fitsY ? 0 : Math.round(shiftY * scale);
      elem.style.transform = `translate(${x}px, ${y}px)`;
    };
    shiftPreview(preview1xCanvasElem, 1);
    shiftPreview(preview2xCanvasElem, 2);
    shiftPreview(preview3xCanvasElem, 3);
  }

  function applyStrokePoints(points: Point[], value: number) {
    let changed = false;
    for (const pt of points) {
      if (setPixelVal(pt.x, pt.y, value)) {
        changed = true;
      }
    }
    if (changed) {
      onPixelChange?.();
      redraw();
    }
  }

  function pushHistory() {
    onSnapshot?.();
  }

  // One undo step per drag, taken before the tracing image first moves
  function pushTracingHistoryOnce() {
    if (traceSnapshotTaken) return;
    traceSnapshotTaken = true;
    pushHistory();
  }

  function getScreenPaintSlotAndColor(isRight: boolean): { slot: number; color: number } {
    if (isDirect) {
      if (isRight) {
        return { slot: 0, color: secondary };
      } else {
        const slot = graphic.depth === 2 ? 1 : (primary < graphic.depth ? primary : 1);
        return { slot, color: primary };
      }
    } else {
      if (isRight) {
        return { slot: 0, color: graphic.slots[0] ?? 0 };
      } else {
        const slot = primary < graphic.depth ? primary : 1;
        return { slot, color: graphic.slots[slot] ?? slot };
      }
    }
  }

  export function paintScreenCharAndColor(col: number, row: number, isRight: boolean) {
    if (!isScreen) return;
    const cols = screenInfo?.columns ?? 40;
    const rows = screenInfo?.rows ?? 25;
    if (col < 0 || col >= cols || row < 0 || row >= rows) return;

    if (isRight) {
      // Right-click: clear cell (char 32 space, slot 0 background color)
      const bgIdx = isDirect ? secondary : (graphic.slots[0] ?? 0);
      graphic.setScreenChar(col, row, 32);
      const eraseColors = Array.from({ length: graphic.depth }, () => bgIdx);
      graphic.setScreenCellColors(col, row, eraseColors);
    } else {
      // Left-click: draw activeCharIndex AND set selected colors
      graphic.setScreenChar(col, row, activeCharIndex);

      const cellColors: number[] = [];
      const bgIdx = isDirect ? secondary : (graphic.slots[0] ?? 0);
      const fgSlot = graphic.depth === 2 ? 1 : (primary < graphic.depth && primary !== 0 ? primary : 1);
      const fgIdx = isDirect ? primary : (graphic.slots[fgSlot] ?? graphic.slots[1] ?? 1);

      for (let s = 0; s < graphic.depth; s++) {
        if (s === 0) {
          cellColors.push(bgIdx);
        } else if (s === fgSlot) {
          cellColors.push(fgIdx);
        } else {
          cellColors.push(isDirect ? s : (graphic.slots[s] ?? s));
        }
      }
      graphic.setScreenCellColors(col, row, cellColors);
    }
  }

  function handleMouseDown(e: MouseEvent) {
    isRightButton = e.button === 2;
    const rect = canvasElem.getBoundingClientRect();
    const canvasX = e.clientX - rect.left;
    const canvasY = e.clientY - rect.top;

    if (isAdjustingTracing && graphic?.tracingImage && graphic.isSprite()) {
      const zoom = ZOOM_LEVELS[zoomIndex];
      const pxW = zoom * drawAspect;
      const pxH = zoom;
      const handleHit = getTracingHandleAt(canvasX, canvasY);
      if (handleHit) {
        isScalingTrace = true;
        dragTraceCorner = handleHit;
        traceStartMouseX = (canvasX - offsetX) / pxW;
        traceStartMouseY = (canvasY - offsetY) / pxH;
        traceStartImage = { ...graphic.tracingImage };
        traceSnapshotTaken = false;
        return;
      }
      if (isInsideTracingImage(canvasX, canvasY)) {
        isDraggingTrace = true;
        traceStartMouseX = (canvasX - offsetX) / pxW;
        traceStartMouseY = (canvasY - offsetY) / pxH;
        traceStartImage = { ...graphic.tracingImage };
        traceSnapshotTaken = false;
        return;
      }
      if (e.button === 1 || effectiveTool === 'pan') {
        isPanning = true;
        panStartX = e.clientX;
        panStartY = e.clientY;
        panStartOffsetX = panOffsetX;
        panStartOffsetY = panOffsetY;
        return;
      }
      return;
    }

    const pt = screenToPixel(canvasX, canvasY);
    if (!inDrawBounds(pt.x, pt.y)) {
      if (selectionRect || floatingPaste) {
        deselect();
      }
      return;
    }

    if (e.button === 1 || effectiveTool === 'pan') {
      // Middle click, Space+click pan, or Pan tool (only when dragging from inside image)
      isPanning = true;
      panStartX = e.clientX;
      panStartY = e.clientY;
      panStartOffsetX = panOffsetX;
      panStartOffsetY = panOffsetY;
      return;
    }

    if (floatingPaste) {
      if (isInsideRect(pt, floatingPaste)) {
        // Clicked inside the floating paste layer -> start dragging to move it
        isMovingPaste = true;
        dragPasteStartPt = pt;
        origPasteX = floatingPaste.x;
        origPasteY = floatingPaste.y;
        return;
      } else {
        // Clicked outside floating paste layer -> commit/merge it
        commitFloatingPaste();
        if (effectiveTool === 'select') {
          isSelecting = true;
          selectionStartPt = pt;
          hasDraggedSelection = false;
          selectionRect = null;
          redraw();
        }
        return;
      }
    }

    if (effectiveTool === 'select') {
      // No floating paste: start dragging selection
      isSelecting = true;
      selectionStartPt = pt;
      hasDraggedSelection = false;
      selectionRect = null;
      redraw();
      return;
    }

    if (isScreen) {
      if (effectiveTool === 'eyedropper') {
        const charCode = graphic.getScreenChar(pt.x, pt.y);
        activeCharIndex = charCode;
        if (isDirect) {
          if (e.button === 2) {
            secondary = graphic.getScreenCellColor(pt.x, pt.y, 0);
          } else {
            primary = graphic.getScreenCellColor(pt.x, pt.y, 1);
          }
        } else {
          if (e.button === 2) {
            graphic.slots[0] = graphic.getScreenCellColor(pt.x, pt.y, 0);
          } else {
            for (let s = 0; s < graphic.depth; s++) {
              graphic.slots[s] = graphic.getScreenCellColor(pt.x, pt.y, s);
            }
          }
          graphic.slots = [...graphic.slots];
          primary = graphic.depth === 2 ? 1 : (primary < graphic.depth ? primary : 1);
          secondary = 0;
          onColorChange?.();
        }
        redraw();
        return;
      }

      if (effectiveTool === 'char') {
        pushHistory();
        isPainting = true;
        lastPaintPt = pt;
        graphic.setScreenChar(pt.x, pt.y, activeCharIndex);
        onPixelChange?.();
        redraw();
        return;
      }

      if (effectiveTool === 'charColor') {
        pushHistory();
        isPainting = true;
        lastPaintPt = pt;
        paintScreenCharAndColor(pt.x, pt.y, isRightButton);
        onPixelChange?.();
        redraw();
        return;
      }

      if (effectiveTool === 'cellColor') {
        pushHistory();
        isPainting = true;
        lastPaintPt = pt;
        const isRight = e.button === 2;
        const { slot, color } = getScreenPaintSlotAndColor(isRight);
        paintSlot = slot;
        paintValue = color;
        graphic.setScreenCellColor(pt.x, pt.y, paintSlot, paintValue);
        onPixelChange?.();
        redraw();
        return;
      }

      if (effectiveTool === 'fill') {
        pushHistory();
        const cols = screenInfo?.columns ?? 40;
        const rows = screenInfo?.rows ?? 25;
        const isFillingChar = tool === 'char';
        const isFillingCharColor = tool === 'charColor';
        const isRight = e.button === 2;
        const { slot, color: fillColor } = getScreenPaintSlotAndColor(isRight);
        const targetChar = graphic.getScreenChar(pt.x, pt.y);
        const targetColor = graphic.getScreenCellColor(pt.x, pt.y, slot);

        const visited = new Uint8Array(cols * rows);
        const queue: Point[] = [pt];
        visited[pt.y * cols + pt.x] = 1;

        while (queue.length > 0) {
          const cur = queue.pop()!;
          if (isFillingCharColor) {
            paintScreenCharAndColor(cur.x, cur.y, isRight);
          } else if (isFillingChar) {
            graphic.setScreenChar(cur.x, cur.y, activeCharIndex);
          } else {
            graphic.setScreenCellColor(cur.x, cur.y, slot, fillColor);
          }
          const neighbors = [
            { x: cur.x + 1, y: cur.y },
            { x: cur.x - 1, y: cur.y },
            { x: cur.x, y: cur.y + 1 },
            { x: cur.x, y: cur.y - 1 },
          ];
          for (const n of neighbors) {
            if (n.x >= 0 && n.x < cols && n.y >= 0 && n.y < rows) {
              const idx = n.y * cols + n.x;
              if (!visited[idx]) {
                const match = isFillingCharColor || isFillingChar
                  ? graphic.getScreenChar(n.x, n.y) === targetChar
                  : graphic.getScreenCellColor(n.x, n.y, slot) === targetColor;
                if (match) {
                  visited[idx] = 1;
                  queue.push(n);
                }
              }
            }
          }
        }
        onPixelChange?.();
        redraw();
        return;
      }
    }

    if (effectiveTool === 'eyedropper') {
      const val = getVisibleVal(pt.x, pt.y);
      if (val !== null) {
        if (e.button === 0) {
          if (!isDirect && graphic.depth === 2 && val === 0) {
            // In 1bpp slotted mode, slot 0 cannot be selected as primary draw slot
          } else {
            primary = val;
          }
        } else if (e.button === 2) {
          secondary = val;
        }
      }
      return;
    }



    if (hiddenLayerName !== null) return;

    paintValue = getEffectivePaintValue(e.button);

    if (effectiveTool === 'fill') {
      pushHistory();
      const pts = floodFill(
        drawWidth,
        drawHeight,
        (x, y) => getPixelVal(x, y),
        pt.x,
        pt.y,
        paintValue
      );
      applyStrokePoints(pts, paintValue);
      return;
    }

    if (effectiveTool === 'line' || effectiveTool === 'rectangle' || effectiveTool === 'ellipse') {
      dragShapeStart = pt;
      isPainting = true;
      updateShapePreview(pt);
      return;
    }

    // Brush painting
    pushHistory();
    isPainting = true;
    lastPaintPt = pt;
    const pts = brushPoints(brushShape, brushSize, pt.x, pt.y);
    applyStrokePoints(pts, paintValue);
  }

  function updateShapePreview(pt: Point) {
    if (!isPainting || !dragShapeStart) return;
    let endPt = pt;
    if (isShiftDown) {
      if (tool === 'line') {
        endPt = snapLine(dragShapeStart.x, dragShapeStart.y, pt.x, pt.y, drawAspect);
      } else {
        // Visual 1:1 constraint for circle / square (adjusting horizontal pixels by drawAspect)
        const dx = pt.x - dragShapeStart.x;
        const dy = pt.y - dragShapeStart.y;
        const sx = dx === 0 ? 1 : Math.sign(dx);
        const sy = dy === 0 ? 1 : Math.sign(dy);
        const visualDx = Math.abs(dx) * drawAspect;
        const visualDy = Math.abs(dy);
        const visualD = Math.max(visualDx, visualDy);
        const targetDx = visualD === 0 ? 0 : Math.max(1, Math.round(visualD / drawAspect));
        const targetDy = visualD;
        endPt = {
          x: dragShapeStart.x + sx * targetDx,
          y: dragShapeStart.y + sy * targetDy,
        };
      }
    }

    if (tool === 'line' || effectiveTool === 'line') {
      previewPoints = linePoints(dragShapeStart.x, dragShapeStart.y, endPt.x, endPt.y);
    } else if (tool === 'rectangle' || effectiveTool === 'rectangle') {
      previewPoints = rectPoints(dragShapeStart.x, dragShapeStart.y, endPt.x, endPt.y, fillMode);
    } else if (tool === 'ellipse' || effectiveTool === 'ellipse') {
      previewPoints = ellipsePoints(dragShapeStart.x, dragShapeStart.y, endPt.x, endPt.y, fillMode);
    }
    redraw();
  }

  function handleMouseMove(e: MouseEvent) {
    const rect = canvasElem.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    if (isPanning) {
      panOffsetX = panStartOffsetX + (e.clientX - panStartX);
      panOffsetY = panStartOffsetY + (e.clientY - panStartY);
      redraw();
      return;
    }

    if (isScalingTrace && traceStartImage && graphic?.tracingImage && graphic.isSprite()) {
      const zoom = ZOOM_LEVELS[zoomIndex];
      const pxW = zoom * drawAspect;
      const pxH = zoom;
      const mouseX = (sx - offsetX) / pxW;
      const mouseY = (sy - offsetY) / pxH;
      const scaled = calculateTracingScale({
        corner: dragTraceCorner,
        mouseX,
        mouseY,
        current: traceStartImage,
        graphicWidth: graphic.width,
        graphicHeight: graphic.height,
        preserveAspect: !e.shiftKey,
      });
      pushTracingHistoryOnce();
      graphic.tracingImage = {
        ...graphic.tracingImage,
        x: scaled.x,
        y: scaled.y,
        width: scaled.width,
        height: scaled.height,
      };
      onTracingChange?.();
      redraw();
      return;
    }

    if (isDraggingTrace && traceStartImage && graphic?.tracingImage && graphic.isSprite()) {
      const zoom = ZOOM_LEVELS[zoomIndex];
      const pxW = zoom * drawAspect;
      const pxH = zoom;
      const curMouseX = (sx - offsetX) / pxW;
      const curMouseY = (sy - offsetY) / pxH;
      const dx = curMouseX - traceStartMouseX;
      const dy = curMouseY - traceStartMouseY;
      const clamped = clampTracingPlacement(
        traceStartImage.x + dx,
        traceStartImage.y + dy,
        traceStartImage.width,
        traceStartImage.height,
        graphic.width,
        graphic.height
      );
      pushTracingHistoryOnce();
      graphic.tracingImage = {
        ...graphic.tracingImage,
        x: clamped.x,
        y: clamped.y,
      };
      onTracingChange?.();
      redraw();
      return;
    }

    if (isAdjustingTracing && graphic?.tracingImage && graphic.isSprite()) {
      const handleHit = getTracingHandleAt(sx, sy);
      hoveredTraceHandle = handleHit;
      isHoveringTraceImage = !handleHit && isInsideTracingImage(sx, sy);

      if (handleHit === 'tl' || handleHit === 'br') {
        tracingCursor = 'nwse-resize';
      } else if (handleHit === 'tr' || handleHit === 'bl') {
        tracingCursor = 'nesw-resize';
      } else if (isHoveringTraceImage) {
        tracingCursor = 'move';
      } else {
        tracingCursor = 'default';
      }
      redrawMainCanvas();
      return;
    }

    const pt = screenToPixel(sx, sy);
    if (inDrawBounds(pt.x, pt.y)) {
      hoverPt = pt;
      onHoverChange?.(pt);
    } else {
      hoverPt = null;
      onHoverChange?.(null);
    }

    if (isMovingPaste && floatingPaste && dragPasteStartPt) {
      const dx = pt.x - dragPasteStartPt.x;
      const dy = pt.y - dragPasteStartPt.y;
      floatingPaste.x = origPasteX + dx;
      floatingPaste.y = origPasteY + dy;
      redraw();
      return;
    }

    if (isSelecting && selectionStartPt) {
      if (pt.x !== selectionStartPt.x || pt.y !== selectionStartPt.y) {
        hasDraggedSelection = true;
      }
      const maxBoundX = isScreen ? (screenInfo?.columns ?? 40) : drawWidth;
      const maxBoundY = isScreen ? (screenInfo?.rows ?? 25) : drawHeight;
      const minX = Math.max(0, Math.min(selectionStartPt.x, pt.x));
      const maxX = Math.min(maxBoundX - 1, Math.max(selectionStartPt.x, pt.x));
      const minY = Math.max(0, Math.min(selectionStartPt.y, pt.y));
      const maxY = Math.min(maxBoundY - 1, Math.max(selectionStartPt.y, pt.y));
      selectionRect = {
        x: minX,
        y: minY,
        w: maxX - minX + 1,
        h: maxY - minY + 1,
      };
      redraw();
      return;
    }

    if (isPainting && isScreen) {
      if (inDrawBounds(pt.x, pt.y)) {
        if (effectiveTool === 'char') {
          if (lastPaintPt) {
            const line = linePoints(lastPaintPt.x, lastPaintPt.y, pt.x, pt.y);
            for (const p of line) {
              graphic.setScreenChar(p.x, p.y, activeCharIndex);
            }
          } else {
            graphic.setScreenChar(pt.x, pt.y, activeCharIndex);
          }
          lastPaintPt = pt;
          onPixelChange?.();
          redraw();
        } else if (effectiveTool === 'charColor') {
          if (lastPaintPt) {
            const line = linePoints(lastPaintPt.x, lastPaintPt.y, pt.x, pt.y);
            for (const p of line) {
              paintScreenCharAndColor(p.x, p.y, isRightButton);
            }
          } else {
            paintScreenCharAndColor(pt.x, pt.y, isRightButton);
          }
          lastPaintPt = pt;
          onPixelChange?.();
          redraw();
        } else if (effectiveTool === 'cellColor') {
          if (lastPaintPt) {
            const line = linePoints(lastPaintPt.x, lastPaintPt.y, pt.x, pt.y);
            for (const p of line) {
              graphic.setScreenCellColor(p.x, p.y, paintSlot, paintValue);
            }
          } else {
            graphic.setScreenCellColor(pt.x, pt.y, paintSlot, paintValue);
          }
          lastPaintPt = pt;
          onPixelChange?.();
          redraw();
        }
      }
      return;
    }

    if (isPainting && dragShapeStart) {
      updateShapePreview(pt);
      return;
    }

    if (isPainting && lastPaintPt) {
      const line = linePoints(lastPaintPt.x, lastPaintPt.y, pt.x, pt.y);
      const allPts: Point[] = [];
      for (const p of line) {
        allPts.push(...brushPoints(brushShape, brushSize, p.x, p.y));
      }
      applyStrokePoints(allPts, paintValue);
      lastPaintPt = pt;
    } else {
      redraw();
    }
  }

  function handleMouseUp() {
    isRightButton = false;
    if (isScalingTrace || isDraggingTrace) {
      isScalingTrace = false;
      isDraggingTrace = false;
      traceStartImage = null;
      redraw();
      return;
    }
    if (isPanning) {
      isPanning = false;
    }
    if (isMovingPaste) {
      isMovingPaste = false;
      dragPasteStartPt = null;
      redraw();
    }
    if (isSelecting) {
      isSelecting = false;
      if (!hasDraggedSelection) {
        // Clicking the graphic eliminates the selection and marching ants
        selectionRect = null;
      }
      selectionStartPt = null;
      hasDraggedSelection = false;
      redraw();
    }
    const wasPainting = isPainting;
    if (isPainting && isScreen) {
      isPainting = false;
      lastPaintPt = null;
      redraw();
      if (wasPainting) {
        onStrokeEnd?.();
      }
      return;
    }
    if (isPainting && dragShapeStart) {
      if (previewPoints.length === 0) {
        updateShapePreview(dragShapeStart);
      }
      if (previewPoints.length > 0) {
        pushHistory();
        applyStrokePoints(previewPoints, paintValue);
      }
      previewPoints = [];
      dragShapeStart = null;
    }
    isPainting = false;
    lastPaintPt = null;
    dragShapeStart = null;
    previewPoints = [];
    redraw();
    if (wasPainting) {
      onStrokeEnd?.();
    }
  }

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    wheelAccumulator += e.deltaY;
    if (Math.abs(wheelAccumulator) >= 30) {
      const delta = wheelAccumulator < 0 ? 1 : -1;
      wheelAccumulator = 0;
      stepZoom(delta);
    }
  }

  function handleSheetMouseDown(e: MouseEvent) {
    if (!sheetCanvasElem || !charsetInfo) return;
    const isRightClick = e.button === 2 || (e.button === 0 && e.ctrlKey);
    if (e.button !== 0 && !isRightClick) return;
    if (isRightClick) {
      e.preventDefault();
    }
    const rect = sheetCanvasElem.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const { charWidth, charHeight, charCount } = charsetInfo;
    const wide = isWide;
    const scale = 2;
    const pixelW = wide ? scale * 2 : scale;
    const cellW = charWidth * pixelW;
    const cellH = charHeight * scale;
    const gap = 1;

    const col = Math.floor((mx - gap) / (cellW + gap));
    const row = Math.floor((my - gap) / (cellH + gap));

    if (col >= 0 && col < sheetCols) {
      const idx = row * sheetCols + col;
      if (idx >= 0 && idx < charCount) {
        if (isRightClick) {
          if (idx !== activeCharIndex && activeCharsetGraphic) {
            if (floatingPaste) cancelFloatingPaste();
            pushHistory();
            const swapped = activeCharsetGraphic.swapChars(activeCharIndex, idx);
            if (swapped) {
              onPixelChange?.();
              onStrokeEnd?.();
            }
            redraw();
          }
          return;
        }

        if (idx !== activeCharIndex && floatingPaste) {
          cancelFloatingPaste();
        }
        activeCharIndex = idx;
        redraw();
      }
    }
  }

  function handleSheetMouseMove(e: MouseEvent) {
    if (!sheetCanvasElem || !charsetInfo) return;
    const rect = sheetCanvasElem.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const { charWidth, charHeight, charCount } = charsetInfo;
    const wide = isWide;
    const scale = 2;
    const pixelW = wide ? scale * 2 : scale;
    const cellW = charWidth * pixelW;
    const cellH = charHeight * scale;
    const gap = 1;

    const col = Math.floor((mx - gap) / (cellW + gap));
    const row = Math.floor((my - gap) / (cellH + gap));

    if (col >= 0 && col < sheetCols) {
      const idx = row * sheetCols + col;
      if (idx >= 0 && idx < charCount) {
        if (sheetHoverChar !== idx) {
          sheetHoverChar = idx;
          redrawSheetCanvas();
        }
        return;
      }
    }
    if (sheetHoverChar !== null) {
      sheetHoverChar = null;
      redrawSheetCanvas();
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;

    if (e.key === 'Enter') {
      if (isAdjustingTracing) {
        e.preventDefault();
        isAdjustingTracing = false;
        return;
      }
      if (floatingPaste) {
        e.preventDefault();
        commitFloatingPaste();
        return;
      }
    }

    if (e.key === 'Delete' || e.key === 'Backspace' || e.code === 'Delete' || e.code === 'Backspace') {
      if (floatingPaste) {
        e.preventDefault();
        cancelFloatingPaste();
        return;
      }
      if (selectionRect) {
        e.preventDefault();
        deleteSelection();
        return;
      }
      if (isCharset && onClear) {
        e.preventDefault();
        onClear();
        return;
      }
    }

    if (e.key === 'Escape' || e.code === 'Escape') {
      if (floatingPaste) {
        e.preventDefault();
        cancelFloatingPaste();
        return;
      }
    }

    if (e.key === 'Alt') {
      isAltDown = true;
      redraw();
    }
    if (e.key === 'Shift') {
      isShiftDown = true;
      if (isPainting && dragShapeStart && hoverPt) {
        updateShapePreview(hoverPt);
      }
    }
    if (e.code === 'Space') {
      e.preventDefault();
      if (!isSpaceDown) {
        isSpaceDown = true;
        redraw();
      }
    }

    // Slot selection hotkeys: 0..9 based on graphic depth
    if (!e.metaKey && !e.ctrlKey && graphic.depth <= 16) {
      const num = parseInt(e.key, 10);
      if (!isNaN(num) && num < graphic.depth) {
        primary = num;
      }
    }
  }

  function handleKeyUp(e: KeyboardEvent) {
    if (e.key === 'Alt') {
      isAltDown = false;
      redraw();
    }
    if (e.key === 'Shift') {
      isShiftDown = false;
      if (isPainting && dragShapeStart && hoverPt) {
        updateShapePreview(hoverPt);
      }
    }
    if (e.code === 'Space') {
      if (isSpaceDown) {
        isSpaceDown = false;
        redraw();
      }
    }
  }

  function prevChar() {
    if (activeCharIndex > 0) {
      if (floatingPaste) {
        cancelFloatingPaste();
      }
      activeCharIndex--;
      redraw();
    }
  }

  function nextChar() {
    if (activeCharIndex < (charsetInfo?.charCount ?? 256) - 1) {
      if (floatingPaste) {
        cancelFloatingPaste();
      }
      activeCharIndex++;
      redraw();
    }
  }



  $effect(() => {
    if (selectionRect || floatingPaste) {
      startMarchingAnts();
    } else {
      stopMarchingAnts();
    }
  });

  $effect(() => {
    // Redraw whenever graphic, palette, activeCharIndex or tool settings update
    projectRevision;
    graphic;
    graphic.pixelAspectRatio;
    graphic.pixelMode;
    isWide;
    drawAspect;
    palette;
    showGrid;
    secondary;
    primary;
    activeCharIndex;
    preview1xCanvasElem;
    preview2xCanvasElem;
    preview3xCanvasElem;
    charCanvasElem;
    tileCanvasElem;
    showFloatingPanel;
    zoomIndex;
    sheetCols;
    recalculateOffsets();
    redraw();
  });

  onMount(() => {
    fitToWindow();
    const observer = new ResizeObserver(() => {
      recalculateOffsets();
      redraw();
    });
    observer.observe(containerElem);

    const handleBlur = () => {
      isSpaceDown = false;
      isAltDown = false;
      isShiftDown = false;
      redraw();
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('blur', handleBlur);

    return () => {
      stopMarchingAnts();
      observer.disconnect();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('blur', handleBlur);
    };
  });
</script>

<div
  bind:this={containerElem}
  class="canvas-container {effectiveTool === 'pan' || isPanning ? 'tool-pan' : ''} {effectiveTool === 'pan' && !isPanning && hoverPt === null ? 'pan-outside' : ''} {floatingPaste !== null ? 'tool-select-move' : ''}"
  style={isAdjustingTracing && tracingCursor ? `cursor: ${tracingCursor}` : ''}
  role="region"
  aria-label="Pixel Drawing Canvas"
  oncontextmenu={(e) => e.preventDefault()}
>
  <!-- Main Drawing Canvas (Sprite or Single Char) -->
  <canvas
    class="pixel-canvas"
    bind:this={canvasElem}
    style={isAdjustingTracing && tracingCursor ? `cursor: ${tracingCursor}` : ''}
    onmousedown={handleMouseDown}
    onmousemove={handleMouseMove}
    onmouseleave={() => {
      if (!isPanning) {
        hoverPt = null;
        hoveredTraceHandle = null;
        isHoveringTraceImage = false;
        tracingCursor = '';
        onHoverChange?.(null);
        redraw();
      }
    }}
    onwheel={handleWheel}
  ></canvas>

  <!-- Charset Navigation Bar (when editing charset) -->
  {#if isCharset}
    <div class="char-nav-bar">
      <button class="nav-btn" onclick={prevChar} disabled={activeCharIndex === 0} title="Previous Character">◀</button>
      <div class="char-info">
        <span class="char-title">Char #{activeCharIndex}</span>
        <span class="char-hex">(${activeCharIndex.toString(16).toUpperCase().padStart(2, '0')})</span>
      </div>
      <button class="nav-btn" onclick={nextChar} disabled={activeCharIndex >= (charsetInfo?.charCount ?? 256) - 1} title="Next Character">▶</button>
    </div>
  {/if}

  <!-- 256 Character Sheet View (docked on right for Charset and Screen) -->
  {#if isCharset || isScreen}
    {#if showFloatingPanel}
      <div class="charset-sheet-panel">
        <div class="sheet-header">
          <div class="sheet-title-group">
            <span class="sheet-title">{isScreen ? 'Characters' : '256-Char Sheet'}</span>
            {#if isScreen}
              <select
                class="sheet-charset-select"
                value={linkedCharset?.name ?? ''}
                title="Select Charset for this Screen"
                aria-label="Screen Charset"
                onmousedown={(e) => e.stopPropagation()}
                onchange={(e) => {
                  const val = (e.target as HTMLSelectElement).value;
                  onSnapshot?.();
                  if (graphic.kind.kind === 'screen') {
                    graphic.kind.charsetId = val || undefined;
                  }
                  onColorChange?.();
                  recalculateOffsets();
                  redraw();
                }}
              >
                {#each availableCharsets as cs}
                  <option value={cs.name}>{cs.name}</option>
                {/each}
                {#if availableCharsets.length === 0}
                  <option value="">(No Charset in Project)</option>
                {/if}
              </select>
            {/if}
          </div>
          <div class="sheet-actions">
            <button
              type="button"
              class="sheet-minimize-btn"
              onclick={() => { showFloatingPanel = false; recalculateOffsets(); redraw(); }}
              title="Minimize Charset Sheet"
              aria-label="Minimize Charset Sheet"
            >
              −
            </button>
          </div>
        </div>
        <div
          class="sheet-canvas-wrapper"
          bind:this={sheetWrapperElem}
          bind:clientWidth={sheetWrapperWidth}
        >
          <canvas
            bind:this={sheetCanvasElem}
            onmousedown={handleSheetMouseDown}
            onmousemove={handleSheetMouseMove}
            onmouseleave={() => { sheetHoverChar = null; redrawSheetCanvas(); }}
            oncontextmenu={(e) => e.preventDefault()}
          ></canvas>
        </div>

        <!-- Charset Preview: Single Selected Char (left), Tiling (right), and Codes Panel -->
        <div class="tile-preview-section">
          <div class="tile-preview-viewport">
            <canvas
              bind:this={charCanvasElem}
              use:initCharCanvas
              class="char-preview-canvas"
              title="Selected character"
            ></canvas>
            <canvas
              bind:this={tileCanvasElem}
              use:initTileCanvas
              class="tile-preview-canvas"
              title="Tiling preview"
            ></canvas>
          </div>
          <div class="charset-codes-panel">
            <div class="code-row">
              <span class="code-label">ASCII:</span>
              <span class="code-value">{charCodes.ascii}</span>
            </div>
          </div>
        </div>
      </div>
    {:else}
      <button
        type="button"
        class="floating-panel-pill"
        onclick={() => { showFloatingPanel = true; recalculateOffsets(); redraw(); }}
        title="Open 256-Char Sheet View"
      >
        🔤 {isScreen ? 'Characters' : '256-Char Sheet'} ▾
      </button>
    {/if}
  {/if}

  {#if !isCharset && !isScreen}
    {#if showFloatingPanel}
      <!-- Sprite Preview Panel (1x and 2x zoom views) -->
      <div class="sprite-preview-panel">
        <div class="sheet-header">
          <div class="sheet-title-group">
            <span class="sheet-title">Preview</span>
            <span class="sheet-meta">{graphicWidth}×{graphicHeight}</span>
          </div>
          <button
            type="button"
            class="sheet-minimize-btn"
            onclick={() => { showFloatingPanel = false; recalculateOffsets(); redraw(); }}
            title="Minimize Preview Panel"
            aria-label="Minimize Preview Panel"
          >
            −
          </button>
        </div>
        <div class="sprite-previews-container">
          <!-- 1x Preview (1:1 pixels) -->
          <div class="preview-box">
            <div class="preview-label">
              <span>1×</span>
            </div>
            <div class="preview-viewport">
              <canvas bind:this={preview1xCanvasElem}></canvas>
            </div>
          </div>

          <!-- 2x Preview (2x zoom) -->
          <div class="preview-box">
            <div class="preview-label">
              <span>2×</span>
            </div>
            <div class="preview-viewport">
              <canvas bind:this={preview2xCanvasElem}></canvas>
            </div>
          </div>

          <!-- 3x Preview (3x zoom) -->
          <div class="preview-box">
            <div class="preview-label">
              <span>3×</span>
            </div>
            <div class="preview-viewport">
              <canvas bind:this={preview3xCanvasElem}></canvas>
            </div>
          </div>
        </div>
      </div>
    {:else}
      <button
        type="button"
        class="floating-panel-pill"
        onclick={() => { showFloatingPanel = true; recalculateOffsets(); redraw(); }}
        title="Open Sprite Preview Panel"
      >
        👁 Preview ({graphicWidth}×{graphicHeight}) ▾
      </button>
    {/if}
  {/if}

  {#if hiddenLayerName !== null}
    <div class="hidden-layer-notice" role="status">
      <span class="hidden-layer-text">“{hiddenLayerName}” is hidden. Show it to edit.</span>
      <button type="button" class="hidden-layer-btn" onclick={() => onShowLayer?.()}>Show</button>
    </div>
  {/if}

  <!-- Floating Zoom Toolbar -->
  <div class="zoom-toolbar">
    <button class="zoom-btn" onclick={zoomOut} title="Zoom Out (-)">−</button>
    <button class="zoom-btn zoom-level" onclick={fitToWindow} title="Click to fit and center (0)">
      {ZOOM_LEVELS[zoomIndex]}×
    </button>
    <button class="zoom-btn" onclick={zoomIn} title="Zoom In (+)">+</button>
    <button class="zoom-btn fit-btn" onclick={fitToWindow} title="Center & Fit (0)">⛶ Center</button>
  </div>
</div>

<style>
  .canvas-container {
    width: 100%;
    height: 100%;
    overflow: hidden;
    position: relative;
    cursor: crosshair;
    background: #141418;
  }
  .canvas-container.tool-pan,
  .canvas-container.tool-pan .pixel-canvas {
    cursor: move;
    cursor: all-scroll;
  }
  .canvas-container.tool-pan.pan-outside,
  .canvas-container.tool-pan.pan-outside .pixel-canvas {
    cursor: default;
  }
  .canvas-container.tool-select-move,
  .canvas-container.tool-select-move .pixel-canvas {
    cursor: move;
    cursor: all-scroll;
  }
  canvas {
    display: block;
    image-rendering: pixelated;
  }
  /* macOS Floating HUD Island */
  .hidden-layer-notice {
    position: absolute;
    top: 10px;
    left: 50%;
    transform: translateX(-50%);
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 24px);
    box-sizing: border-box;
    padding: 5px 6px 5px 12px;
    background: rgba(30, 30, 38, 0.94);
    border: 1px solid rgba(255, 204, 0, 0.4);
    border-radius: 999px;
    color: #f5f5f7;
    font-size: 11px;
    z-index: 30;
  }
  .hidden-layer-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .hidden-layer-btn {
    flex-shrink: 0;
    padding: 3px 10px;
    background: #0a84ff;
    border: none;
    border-radius: 999px;
    color: #ffffff;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
  }
  .hidden-layer-btn:hover {
    background: #0071e3;
  }
  .zoom-toolbar {
    position: absolute;
    bottom: 14px;
    left: 14px;
    display: flex;
    align-items: center;
    background: rgba(30, 30, 38, 0.88);
    backdrop-filter: blur(20px) saturate(180%);
    -webkit-backdrop-filter: blur(20px) saturate(180%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 999px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    padding: 3px 5px;
    gap: 2px;
    z-index: 50;
  }
  .zoom-btn {
    background: transparent;
    border: none;
    color: #e5e5ea;
    padding: 4px 10px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    border-radius: 999px;
    transition: all 0.12s ease;
  }
  .zoom-btn:hover {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
  }
  .zoom-level {
    font-weight: 600;
    font-size: 11px;
    min-width: 44px;
    text-align: center;
    font-family: ui-monospace, SFMono-Regular, monospace;
    color: #ffffff;
  }
  .fit-btn {
    font-size: 11px;
    padding: 4px 11px;
  }
  .char-nav-bar {
    position: absolute;
    top: 14px;
    left: 14px;
    display: flex;
    align-items: center;
    gap: 6px;
    background: rgba(30, 30, 38, 0.88);
    backdrop-filter: blur(20px) saturate(180%);
    -webkit-backdrop-filter: blur(20px) saturate(180%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 999px;
    padding: 4px 10px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    z-index: 50;
    color: #f5f5f7;
    font-size: 12px;
  }
  .nav-btn {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.1);
    color: #ffffff;
    padding: 3px 8px;
    border-radius: 999px;
    cursor: pointer;
    font-size: 10px;
    transition: all 0.12s ease;
  }
  .nav-btn:hover:not(:disabled) {
    background: rgba(255, 255, 255, 0.18);
  }
  .nav-btn:disabled {
    opacity: 0.3;
    cursor: default;
  }
  .char-info {
    display: flex;
    align-items: baseline;
    gap: 5px;
    font-weight: 600;
  }
  .char-hex {
    font-family: ui-monospace, monospace;
    color: #0a84ff;
    font-size: 11px;
    font-weight: 500;
  }

  /* macOS Floating Inspector Panels */
  .charset-sheet-panel {
    position: absolute;
    top: 14px;
    right: 14px;
    width: 295px;
    max-height: calc(100% - 28px);
    background: rgba(32, 32, 40, 0.94);
    backdrop-filter: blur(30px) saturate(190%);
    -webkit-backdrop-filter: blur(30px) saturate(190%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 12px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(0, 0, 0, 0.25);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    z-index: 40;
  }
  .sheet-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 8px 12px;
    background: rgba(255, 255, 255, 0.03);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .sheet-title-group {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
  }
  .sheet-title {
    font-weight: 600;
    font-size: 12px;
    color: #ffffff;
    letter-spacing: -0.1px;
    white-space: nowrap;
  }
  .sheet-charset-select {
    flex: 1;
    min-width: 0;
    max-width: 175px;
    background: rgba(0, 0, 0, 0.4);
    border: 1px solid rgba(255, 255, 255, 0.15);
    color: #ffffff;
    padding: 3px 6px;
    border-radius: 4px;
    font-size: 11px;
    outline: none;
    cursor: pointer;
    text-overflow: ellipsis;
    white-space: nowrap;
    overflow: hidden;
  }
  .sheet-charset-select:hover {
    border-color: rgba(255, 255, 255, 0.25);
    background: rgba(0, 0, 0, 0.55);
  }
  .sheet-charset-select:focus {
    border-color: #0a84ff;
    box-shadow: 0 0 0 2px rgba(10, 132, 255, 0.3);
  }
  .sheet-charset-select option {
    background: #1c1c1e;
    color: #ffffff;
  }
  .sheet-actions {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .sheet-minimize-btn {
    background: rgba(255, 255, 255, 0.08);
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: #c7c7cc;
    width: 20px;
    height: 20px;
    border-radius: 4px;
    font-size: 14px;
    line-height: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    padding: 0;
    transition: all 0.12s ease;
  }
  .sheet-minimize-btn:hover {
    background: rgba(255, 255, 255, 0.16);
    color: #ffffff;
    border-color: rgba(255, 255, 255, 0.22);
  }
  .floating-panel-pill {
    position: absolute;
    top: 14px;
    right: 14px;
    background: rgba(30, 30, 38, 0.88);
    backdrop-filter: blur(20px) saturate(180%);
    -webkit-backdrop-filter: blur(20px) saturate(180%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    color: #f5f5f7;
    padding: 5px 12px;
    border-radius: 999px;
    font-size: 11px;
    font-weight: 500;
    cursor: pointer;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    z-index: 40;
    transition: all 0.15s ease;
  }
  .floating-panel-pill:hover {
    background: rgba(45, 45, 56, 0.95);
    border-color: rgba(10, 132, 255, 0.5);
    color: #ffffff;
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
  }
  .sheet-meta {
    font-size: 11px;
    color: #8e8e93;
    font-family: ui-monospace, monospace;
  }
  .sheet-canvas-wrapper {
    overflow-x: hidden;
    overflow-y: auto;
    display: flex;
    align-items: flex-start;
    justify-content: center;
    padding: 10px;
    background: #111116;
    flex-shrink: 1;
    min-height: 100px;
  }
  .tile-preview-section {
    display: flex;
    flex-direction: column;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    background: #111116;
    flex-shrink: 0;
  }
  .tile-preview-viewport {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 16px;
    padding: 10px;
    background: #0d0d12;
    overflow: auto;
  }
  .char-preview-canvas,
  .tile-preview-canvas {
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.12);
    image-rendering: pixelated;
  }
  .charset-codes-panel {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 7px 12px;
    background: #111116;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
  .code-row {
    display: flex;
    justify-content: flex-start;
    align-items: center;
    gap: 8px;
    font-size: 11px;
    line-height: 1.4;
  }
  .code-label {
    color: #8e8e93;
    font-size: 11px;
    font-weight: 500;
  }
  .code-value {
    color: #f5f5f7;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: -0.2px;
  }
  .sprite-preview-panel {
    position: absolute;
    top: 14px;
    right: 14px;
    width: 235px;
    max-height: calc(100% - 28px);
    background: rgba(32, 32, 40, 0.94);
    backdrop-filter: blur(30px) saturate(190%);
    -webkit-backdrop-filter: blur(30px) saturate(190%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 12px;
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(0, 0, 0, 0.25);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    z-index: 40;
  }
  .sprite-previews-container {
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    overflow-y: auto;
  }
  .preview-box {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .preview-label {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
    font-weight: 600;
    color: #8e8e93;
  }
  .preview-viewport {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 110px;
    background: #111116;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    overflow: hidden;
    position: relative;
  }
  .preview-viewport canvas {
    flex-shrink: 0;
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.6);
    border: 1px solid rgba(255, 255, 255, 0.12);
    image-rendering: pixelated;
  }
</style>
