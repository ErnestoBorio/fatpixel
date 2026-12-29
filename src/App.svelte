<script lang="ts">
  import { onMount, untrack, tick } from 'svelte';
  import { Project } from './model/project';
  import { Graphic, depthFromBpp, type Bpp } from './model/graphic';
  import { isDirectColorMode, renderScreenPixels, slotColor } from './model/render';
  import { History, type ProjectSnapshot, cloneProjectSnapshot } from './model/history';
  import type { ToolType } from './tools';
  import { ZOOM_LEVELS, type BrushShape, type Point } from './raster';
  import Canvas from './ui/Canvas.svelte';
  import PalettePanel from './ui/PalettePanel.svelte';
  import ToolsPanel from './ui/ToolsPanel.svelte';
  import GraphicsPanel from './ui/GraphicsPanel.svelte';
  import LayersPanel from './ui/LayersPanel.svelte';
  import MenuBar from './ui/MenuBar.svelte';
  import StatusBar, { type SaveStatus } from './ui/StatusBar.svelte';
  import HelpModal, { type HelpTab } from './ui/HelpModal.svelte';
  import { defaultPalette, getBuiltinPalette, type Palette } from './model/palette';
  import {
    saveAllToStorage,
    loadAllFromStorage,
    type EditorSettings,
  } from './model/storage';
  import {
    copyFromGraphic,
    copyMergedFromGraphic,
    pasteToGraphic,
    getMemoryClipboard,
  } from './model/clipboard';
  import { SYSTEM_PRESETS } from './model/presets';
  import { readImageRgba, type DecodedImage } from './model/importPng';
  import { loadCsvGraphic } from './model/importCsv';
  import { exportGraphicToCsv } from './model/exportCsv';
  import { exportGraphicBinary } from './model/exportBinary';
  import { createDefaultCharset, type CharsetPresetType } from './model/defaultCharset';
  import { isMac, getShortcuts } from './platform';
  import ImportModal from './ui/ImportModal.svelte';
  import { readTracingImageFile, createInitialTracingImage } from './model/tracing';

  let shortcuts = $derived(getShortcuts());

  function migrateInitialProject(p: Project | null): Project {
    if (!p) return new Project();
    for (const g of p.graphics) {
      if (g.isScreen() && g.zoomIndex !== undefined && g.zoomIndex > 4) {
        delete g.zoomIndex;
      }
    }
    if (p.graphics.length === 1) {
      const g = p.graphics[0];
      if (g.name === 'sprite 1' && g.width === 24 && g.height === 21 && g.layers.length === 1 && !g.hasDrawnPixels()) {
        return new Project();
      }
      if (g.name === 'FatPixel' && g.width === 160 && g.height === 200) {
        g.name = "Ghosts 'n' Goblins";
      }
    }
    return p;
  }

  const stored = loadAllFromStorage();
  const initialProject = migrateInitialProject(stored.project);
  const initialSettings = stored.settings ?? {};

  let project = $state(initialProject);
  let activeGraphicIndex = $state(
    Math.min(
      Math.max(0, initialSettings.activeGraphicIndex ?? 0),
      Math.max(0, initialProject.graphics.length - 1)
    )
  );
  let activeCharIndex = $state(
    Math.min(Math.max(0, initialSettings.activeCharIndex ?? 0), 255)
  );
  let history = $state(new History<ProjectSnapshot>(100, cloneProjectSnapshot));
  let historyVersion = $state(0);
  let stateVersion = $state(0);

  let tool = $state<ToolType>(
    initialSettings.tool && (initialSettings.tool as string) !== 'select' && (initialSettings.tool as string) !== 'eraser'
      ? (initialSettings.tool as ToolType)
      : 'pencil'
  );
  let toolBeforeSpace: ToolType | null = null;
  let brushShape = $state<BrushShape>(initialSettings.brushShape ?? 'square');
  let brushSize = $state(initialSettings.brushSize ?? 1);
  let fillMode = $state(initialSettings.fillMode ?? false);
  const defaultPri = initialProject.graphics[0]?.bpp === 8 ? 15 : 1;
  const defaultSec = initialProject.graphics[0]?.bpp === 8 ? 16 : 0;
  let primary = $state(initialSettings.primary ?? defaultPri);
  let secondary = $state(initialSettings.secondary ?? defaultSec);
  let showGrid = $state(initialSettings.showGrid ?? true);
  let zoomIndex = $state(
    (() => {
      const g = initialProject.graphics[
        Math.min(
          Math.max(0, initialSettings.activeGraphicIndex ?? 0),
          Math.max(0, initialProject.graphics.length - 1)
        )
      ];
      if (g?.isScreen()) {
        return g.zoomIndex !== undefined && g.zoomIndex <= 4 ? g.zoomIndex : 1;
      }
      return g?.zoomIndex ?? initialSettings.zoomIndex ?? 7;
    })()
  );
  // Older sessions didn't record this, so treat a restored project as unexported to be safe
  let isDirty = $state(initialSettings.isDirty ?? stored.project !== null);
  let saveStatus = $state<SaveStatus>('saved');
  let hoverPt = $state<Point | null>(null);
  let clipboardHasItem = $state(false);

  let lastActiveGraphic = $state<Graphic | null>(initialProject.graphics[0] ?? null);
  let lastActivePalette = $state<Palette>(
    initialProject.graphics[0] ? initialProject.paletteOf(initialProject.graphics[0]) : defaultPalette()
  );
  let lastActiveGraphicRef: Graphic | null = null;

  // Restore saved zoom level when selecting / switching to a different graphic
  $effect(() => {
    const current = activeGraphic;
    if (current) {
      lastActiveGraphic = current;
      lastActivePalette = project.paletteOf(current);
      if (current !== lastActiveGraphicRef) {
        lastActiveGraphicRef = current;
        if (current.zoomIndex !== undefined && (!current.isScreen() || current.zoomIndex <= 4)) {
          zoomIndex = current.zoomIndex;
        } else {
          tick().then(() => {
            canvasRef?.fitToWindow();
          });
        }
      }
    }
  });

  // Save each graphic's last used zoom level whenever zoomIndex changes
  $effect(() => {
    const currentZoom = zoomIndex;
    const current = untrack(() => activeGraphic);
    if (current) {
      current.zoomIndex = currentZoom;
    }
  });
  let hasSavedFile = $state(
    initialSettings.hasSavedFile ?? (Boolean(initialProject.name) && initialProject.name !== 'Untitled')
  );
  let savedFileName = $state(
    initialSettings.savedFileName || (initialProject.name !== 'Untitled' ? initialProject.name : '')
  );
  let showSaveAsModal = $state(false);
  let saveAsInputName = $state('');
  let showHelpModal = $state(false);
  let activeHelpTab = $state<HelpTab>('overview');
  let showImportModal = $state(false);
  let pendingImageInfo = $state<DecodedImage | null>(null);

  function openHelp(tab: HelpTab = 'overview') {
    activeHelpTab = tab;
    showHelpModal = true;
  }

  let windowHeight = $state(typeof window !== 'undefined' ? window.innerHeight : 900);
  let windowWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1400);
  let showLeftPanel = $state(true);
  let showRightPanel = $state(true);


  let canvasRef: any = $state();
  let fileInputRef: HTMLInputElement;
  let pngInputRef: HTMLInputElement;
  let csvInputRef: HTMLInputElement;
  let traceInputRef: HTMLInputElement;
  let isAdjustingTracing = $state(false);

  let activeGraphic = $derived.by(() => {
    stateVersion;
    if (project.graphics.length === 0) return null;
    return project.graphics[activeGraphicIndex] ?? project.graphics[0] ?? null;
  });

  /** Hidden layers can't be edited, since the changes wouldn't be seen. */
  let isActiveLayerHidden = $derived.by(() => {
    stateVersion;
    return Boolean(activeGraphic?.isSprite() && !activeGraphic.activeLayer.visible);
  });

  let hasLayers = $derived.by(() => {
    stateVersion;
    return (activeGraphic?.layers.length ?? 0) > 1;
  });

  let activePalette = $derived.by(() => {
    stateVersion;
    if (activeGraphic) {
      return project.paletteOf(activeGraphic);
    }
    return lastActivePalette;
  });



  $effect(() => {
    if (activeGraphic?.isScreen()) {
      if (
        tool !== 'char' &&
        tool !== 'charColor' &&
        tool !== 'cellColor' &&
        tool !== 'select' &&
        tool !== 'fill' &&
        tool !== 'eyedropper' &&
        tool !== 'pan'
      ) {
        tool = 'char';
      }
    } else if (tool === 'char' || tool === 'charColor' || tool === 'cellColor') {
      tool = 'pencil';
    }
  });

  let prevToolForTracing: ToolType | null = null;
  $effect(() => {
    const currentTool = tool;
    if (prevToolForTracing !== null && currentTool !== prevToolForTracing) {
      if (isAdjustingTracing) {
        isAdjustingTracing = false;
      }
    }
    prevToolForTracing = currentTool;
  });

  $effect(() => {
    if (activeGraphic && !activeGraphic.isSprite() && isAdjustingTracing) {
      isAdjustingTracing = false;
    }
  });

  let currentZoom = $derived(ZOOM_LEVELS[zoomIndex] ?? 16);

  function getCurrentSettings(): EditorSettings {
    return {
      activeGraphicIndex,
      activeCharIndex,
      tool,
      brushShape,
      brushSize,
      fillMode,
      primary,
      secondary,
      showGrid,
      zoomIndex,
      savedFileName,
      hasSavedFile,
      isDirty,
    };
  }

  // Saving serializes the whole project, so changes are saved once things go quiet instead of
  // on every brush movement. A failed save stays pending and is retried by the autosave.
  const SAVE_DELAY_MS = 300;
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  let savePending = false;

  function saveNow() {
    clearTimeout(saveTimer);
    const ok = saveAllToStorage(project, getCurrentSettings());
    savePending = !ok;
    saveStatus = ok ? 'saved' : 'failed';
  }

  function scheduleSave() {
    savePending = true;
    if (saveStatus === 'saved') saveStatus = 'saving';
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DELAY_MS);
  }

  function savePendingChanges() {
    if (savePending) saveNow();
  }

  function markDirty() {
    isDirty = true;
    scheduleSave();
  }

  function notifyGraphicChange() {
    project = new Project(project.name, project.graphics.map((g) => g.clone()), project.customPalettes);
    stateVersion++;
    markDirty();
    if (activeGraphic) {
      canvasRef?.recalculateOffsets();
      canvasRef?.redraw();
    }
  }

  /**
   * Call before changing palettes. If the pixels are direct palette colors and will become slot
   * indices under the new palette, converts them so they keep pointing at the same colors.
   */
  function keepColorsAcrossPalettes(g: Graphic, newPaletteId: string, newBpp: Bpp) {
    const newSize = getBuiltinPalette(newPaletteId)?.colors.length;
    if (!newSize || g.isScreen() || g.depth === 256 || project.isCharsetInUse(g)) return;
    const isDirectNow = isDirectColorMode(g, project.paletteOf(g));
    const usesSlotsNext = newSize === 256 || depthFromBpp(newBpp) < newSize;
    if (isDirectNow && usesSlotsNext) g.directToSlots();
  }

  function handlePaletteSelect(paletteId: string) {
    const g = project.graphics[activeGraphicIndex] ?? lastActiveGraphic;
    if (g) {
      if (project.graphics[activeGraphicIndex]) {
        pushHistorySnapshot();
      }
      keepColorsAcrossPalettes(g, paletteId, g.bpp);
      g.palette = { kind: 'builtin', id: paletteId };
      const pal = project.paletteOf(g);
      if (pal) {
        lastActivePalette = pal;
        const palCount = pal.colors.length;
        const bppMax = 1 << g.bpp;
        if (palCount === 256) {
          g.setBpp(8);
        } else if (palCount < bppMax) {
          // Rule: A palette will never have the same or more slots than the color count of the palette.
          // If the palette has fewer colors than current bpp allows, clamp bpp to match the palette count
          let newBpp: Bpp = 1;
          if (palCount >= 128) newBpp = 7;
          else if (palCount >= 64) newBpp = 6;
          else if (palCount >= 32) newBpp = 5;
          else if (palCount >= 16) newBpp = 4;
          else if (palCount >= 8) newBpp = 3;
          else if (palCount >= 4) newBpp = 2;
          else newBpp = 1;
          g.setBpp(newBpp);
        }
        if (g.slots && g.slots.length > 0) {
          g.slots = g.slots.map((s) => s % palCount);
        }
      }
    }
    notifyGraphicChange();
  }

  /** Remembers which palette colors the left and right buttons draw with. */
  function captureDrawColors(g: Graphic) {
    const direct = isDirectColorMode(g, project.paletteOf(g));
    return {
      paletteId: g.palette.id,
      depth: g.depth,
      primary: direct ? primary : (g.slots[primary] ?? primary),
      secondary: direct ? secondary : (g.slots[0] ?? 0),
    };
  }

  /** Selects the remembered colors again after a bit depth change on the same palette. */
  function restoreDrawColors(before: ReturnType<typeof captureDrawColors>, g: Graphic) {
    if (g.depth === before.depth || g.palette.id !== before.paletteId) return;
    // Pixels of a charset used by a screen are still slot numbers, so its selection is too
    if (project.isCharsetInUse(g)) return;
    if (isDirectColorMode(g, project.paletteOf(g))) {
      primary = before.primary;
      secondary = before.secondary;
    } else if (g.slots[primary] !== before.primary || primary >= g.depth) {
      const slot = g.slots.indexOf(before.primary);
      if (slot >= 0) primary = slot;
    }
  }

  function handleBppChange(bpp: Bpp) {
    const g = activeGraphic;
    if (!g) return;
    pushHistorySnapshot();
    const drawColors = captureDrawColors(g);
    g.setBpp(bpp, project.isCharsetInUse(g) ? undefined : project.paletteOf(g).colors.length);
    restoreDrawColors(drawColors, g);
    notifyGraphicChange();
  }

  function handleApplyPreset(presetId: string) {
    const g = project.graphics[activeGraphicIndex];
    if (!g) return;
    const preset = SYSTEM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;

    pushHistorySnapshot();

    const drawColors = captureDrawColors(g);

    // 1. Set palette
    const samePalette = g.palette.id === preset.paletteId;
    if (!samePalette) {
      keepColorsAcrossPalettes(g, preset.paletteId, g.isCharset() ? preset.charset.bpp : preset.sprite.bpp);
    }
    g.palette = { kind: 'builtin', id: preset.paletteId };
    const pal = project.paletteOf(g);
    const palCount = pal?.colors.length ?? 16;

    // On the same palette, changing bpp must not change the visible colors
    const colorSafeSize = samePalette && !project.isCharsetInUse(g) ? palCount : undefined;

    // 2. Set graphic settings based on kind (sprite vs charset)
    if (g.isSprite()) {
      g.setBpp(preset.sprite.bpp, colorSafeSize);
      g.setPixelAspectRatio(preset.sprite.pixelAspectRatio);
      if (preset.sprite.width && preset.sprite.height) {
        g.resize(preset.sprite.width, preset.sprite.height);
      }
    } else if (g.isCharset()) {
      g.setBpp(preset.charset.bpp, colorSafeSize);
      g.setPixelAspectRatio(preset.charset.pixelAspectRatio);
      g.resizeCharset(preset.charset.charWidth, preset.charset.charHeight);
    }

    // 3. Clamp slot colors to new palette size
    if (g.slots && g.slots.length > 0) {
      g.slots = g.slots.map((s) => s % palCount);
    }

    // 4. Keep the drawing colors, and clamp them to the palette
    restoreDrawColors(drawColors, g);
    if (primary >= palCount) {
      primary = Math.max(0, palCount - 1);
    }
    if (secondary >= palCount) {
      secondary = Math.max(0, palCount - 1);
    }

    notifyGraphicChange();
    canvasRef?.fitToWindow();
  }

  let isDirect = $derived.by(() => {
    stateVersion;
    const g = activeGraphic ?? lastActiveGraphic;
    if (!g) return true;
    return isDirectColorMode(g, activePalette);
  });

  $effect(() => {
    stateVersion;
    const g = activeGraphic ?? lastActiveGraphic;
    if (isDirect) {
      if (primary >= activePalette.colors.length) {
        primary = Math.max(0, activePalette.colors.length - 1);
      }
      if (secondary >= activePalette.colors.length) {
        secondary = Math.max(0, activePalette.colors.length - 1);
      }
    } else if (g) {
      // In 1bpp mode (depth 2), slot 0 is strictly for right-button, primary must be slot 1
      if (g.depth === 2 && primary === 0) {
        primary = 1;
      }
      if (primary >= g.depth) {
        primary = Math.max(1, g.depth - 1);
      }
    }
  });

  $effect(() => {
    // Save settings whenever any setting changes
    activeGraphicIndex;
    activeCharIndex;
    tool;
    brushShape;
    brushSize;
    fillMode;
    primary;
    secondary;
    showGrid;
    zoomIndex;
    stateVersion;

    untrack(scheduleSave);
  });

  function createProjectSnapshot(): ProjectSnapshot {
    return {
      graphics: project.graphics.map((g) => g.clone()),
      activeGraphicIndex,
    };
  }

  function pushHistorySnapshot() {
    history.pushSnapshot(createProjectSnapshot());
    historyVersion++;
  }

  function restoreSnapshot(snapshot: ProjectSnapshot) {
    const before = activeGraphic;
    const drawColors = before && captureDrawColors(before);
    project.graphics = snapshot.graphics;
    activeGraphicIndex = Math.min(snapshot.activeGraphicIndex, project.graphics.length - 1);
    const after = project.graphics[activeGraphicIndex];
    if (drawColors && after?.name === before.name) restoreDrawColors(drawColors, after);
    historyVersion++;
    notifyGraphicChange();
  }

  function handleUndo() {
    canvasRef?.commitFloatingPaste();
    const prev = history.undo(createProjectSnapshot());
    if (prev) restoreSnapshot(prev);
  }

  function handleRedo() {
    canvasRef?.commitFloatingPaste();
    const next = history.redo(createProjectSnapshot());
    if (next) restoreSnapshot(next);
  }

  function triggerDownload(fileName: string) {
    const json = project.toJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileName}.pxp`;
    a.click();
    URL.revokeObjectURL(url);
    isDirty = false;
    saveNow();
  }

  function saveProject() {
    if (!hasSavedFile || !savedFileName.trim()) {
      saveProjectAs();
    } else {
      triggerDownload(savedFileName.trim());
    }
  }

  function saveProjectAs() {
    saveAsInputName = savedFileName || (project.name !== 'Untitled' ? project.name : '');
    showSaveAsModal = true;
  }

  function handleSaveAsSubmit(e?: Event) {
    e?.preventDefault();
    const cleanName = saveAsInputName.replace(/\.pxp$/i, '').trim() || 'untitled';
    savedFileName = cleanName;
    hasSavedFile = true;
    project.name = cleanName;
    showSaveAsModal = false;
    triggerDownload(cleanName);
  }

  function handleSaveAsCancel() {
    showSaveAsModal = false;
  }

  function openProject() {
    fileInputRef.click();
  }

  function handleFileSelect(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = ''; // Let the same file be picked again
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        const opened = Project.fromJson(text);
        if (
          isDirty &&
          !confirm(`Open "${file.name}"? Changes to the current project that you haven't saved to a file will be lost.`)
        ) {
          return;
        }
        canvasRef?.cancelFloatingPaste();
        project = opened;
        const fileNameWithoutExt = file.name.replace(/\.pxp$/i, '').replace(/\.json$/i, '').trim();
        savedFileName = fileNameWithoutExt || project.name || 'untitled';
        hasSavedFile = true;
        if (fileNameWithoutExt && (!project.name || project.name === 'Untitled')) {
          project.name = fileNameWithoutExt;
        }
        activeGraphicIndex = 0;
        activeCharIndex = 0;
        history.clear();
        historyVersion++;
        notifyGraphicChange();
        canvasRef?.fitToWindow();
        isDirty = false;
        saveNow();
      } catch (err) {
        alert(`Failed to load project: ${err}`);
      }
    };
    reader.readAsText(file);
  }

  function importPng() {
    pngInputRef.click();
  }

  async function handlePngSelect(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    try {
      const decoded = await readImageRgba(file);
      pendingImageInfo = decoded;
      showImportModal = true;
    } catch (err) {
      alert(`Failed to import PNG: ${err}`);
    }
  }

  function handleImportConfirm(graphic: Graphic) {
    pushHistorySnapshot();
    project.graphics = [...project.graphics, graphic];
    activeGraphicIndex = project.graphics.length - 1;
    notifyGraphicChange();
    canvasRef?.fitToWindow();
  }

  function importCsv() {
    csvInputRef.click();
  }

  async function handleCsvSelect(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    input.value = '';
    try {
      const graphic = await loadCsvGraphic(file);
      pushHistorySnapshot();
      project.graphics = [...project.graphics, graphic];
      activeGraphicIndex = project.graphics.length - 1;
      notifyGraphicChange();
      canvasRef?.fitToWindow();
    } catch (err) {
      alert(`Failed to import CSV: ${err}`);
    }
  }

  function importTracingImage() {
    if (!activeGraphic || !activeGraphic.isSprite()) return;
    traceInputRef.click();
  }

  async function handleTraceImageSelect(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !activeGraphic || !activeGraphic.isSprite()) return;
    input.value = '';
    try {
      const { dataUrl, width, height } = await readTracingImageFile(file);
      pushHistorySnapshot();
      activeGraphic.tracingImage = createInitialTracingImage(
        activeGraphic.width,
        activeGraphic.height,
        width,
        height,
        dataUrl
      );
      isAdjustingTracing = true;
      notifyGraphicChange();
    } catch (err) {
      alert(`Failed to load tracing image: ${err}`);
    }
  }

  function clearTracingImage() {
    if (!activeGraphic?.tracingImage) return;
    pushHistorySnapshot();
    activeGraphic.tracingImage = null;
    isAdjustingTracing = false;
    notifyGraphicChange();
  }

  function handleTracingOpacityChange(val: number) {
    if (!activeGraphic?.tracingImage) return;
    activeGraphic.tracingImage.opacity = Math.max(0.05, Math.min(1, val));
    notifyGraphicChange();
  }

  function exportPng() {
    if (!activeGraphic) return;
    const canvas = document.createElement('canvas');
    if (activeGraphic.isScreen()) {
      const { width, height, data } = renderScreenPixels(
        activeGraphic,
        project.findCharsetForScreen(activeGraphic),
        activePalette
      );
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.putImageData(new ImageData(data, width, height), 0, 0);
    } else {
      const w = activeGraphic.sheetWidth();
      const h = activeGraphic.sheetHeight();
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const pixels = activeGraphic.mergedPixels();
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const val = pixels[y * w + x];
          if (activeGraphic.transparentSlot === val) continue;
          const col = slotColor(activeGraphic, activePalette, val);
          ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
          ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${activeGraphic.name.toLowerCase().replace(/\s+/g, '_')}.png`;
    a.click();
  }

  function exportCsv() {
    if (!activeGraphic) return;
    const csv = exportGraphicToCsv(activeGraphic);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeGraphic.name.toLowerCase().replace(/\s+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function exportBinary() {
    if (!activeGraphic) return;
    const bin = exportGraphicBinary(activeGraphic);
    const blob = new Blob([bin.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeGraphic.name.toLowerCase().replace(/\s+/g, '_')}.bin`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function addSprite() {
    pushHistorySnapshot();
    const name = `sprite ${project.graphics.length + 1}`;
    project.graphics = [...project.graphics, Graphic.newSprite(name, 24, 21, 2, 'hires')];
    activeGraphicIndex = project.graphics.length - 1;
    notifyGraphicChange();
    canvasRef?.fitToWindow();
  }

  function addCharset(preset: CharsetPresetType = 'c64_upper') {
    pushHistorySnapshot();
    const count = project.graphics.length + 1;
    let name = `charset ${count}`;
    if (preset === 'c64_upper') name = `C64 PETSCII Upper Charset ${count}`;
    else if (preset === 'c64_lower') name = `C64 PETSCII Lower Charset ${count}`;
    else if (preset === 'cp437') name = `CP437 Charset ${count}`;
    else if (preset === 'blank') name = `charset ${count}`;
    project.graphics = [...project.graphics, createDefaultCharset(preset, name)];
    activeGraphicIndex = project.graphics.length - 1;
    notifyGraphicChange();
    canvasRef?.fitToWindow();
  }

  function addScreen() {
    pushHistorySnapshot();
    let charset = activeGraphic?.isCharset()
      ? activeGraphic
      : (activeGraphic?.isScreen() ? project.findCharsetForScreen(activeGraphic) : null) ?? project.graphics.find((g) => g.isCharset());
    if (!charset) {
      charset = createDefaultCharset('c64_upper', 'C64 PETSCII Upper Charset 1');
      project.graphics = [...project.graphics, charset];
    }
    const name = `screen ${project.graphics.length + 1}`;
    const screen = Graphic.newScreen(name, 40, 25, charset.name, charset.depth, charset.pixelMode);
    screen.palette = { ...charset.palette };
    screen.slots = [...charset.slots];
    screen.clearScreen(32, [...charset.slots]);
    project.graphics = [...project.graphics, screen];
    activeGraphicIndex = project.graphics.length - 1;
    tool = 'char';
    notifyGraphicChange();
    canvasRef?.fitToWindow();
  }

  function duplicateGraphic(idx: number) {
    const src = project.graphics[idx];
    if (!src) return;
    pushHistorySnapshot();
    const dup = src.clone();
    dup.name = `${src.name} copy`;
    project.graphics = [
      ...project.graphics.slice(0, idx + 1),
      dup,
      ...project.graphics.slice(idx + 1),
    ];
    activeGraphicIndex = idx + 1;
    notifyGraphicChange();
  }

  function deleteGraphic(idx: number) {
    if (idx < 0 || idx >= project.graphics.length) return;
    if (activeGraphic) {
      lastActiveGraphic = activeGraphic;
      lastActivePalette = project.paletteOf(activeGraphic);
    }
    pushHistorySnapshot();
    project.graphics = project.graphics.filter((_, i) => i !== idx);
    if (project.graphics.length === 0) {
      activeGraphicIndex = 0;
    } else if (activeGraphicIndex >= project.graphics.length) {
      activeGraphicIndex = project.graphics.length - 1;
    }
    notifyGraphicChange();
    if (activeGraphic && activeGraphic.zoomIndex === undefined) {
      canvasRef?.fitToWindow();
    }
  }

  function reorderGraphics(fromIdx: number, toIdx: number) {
    if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0) return;
    if (fromIdx >= project.graphics.length || toIdx >= project.graphics.length) return;

    pushHistorySnapshot();

    const list = [...project.graphics];
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    project.graphics = list;

    if (activeGraphicIndex === fromIdx) {
      activeGraphicIndex = toIdx;
    } else if (fromIdx < activeGraphicIndex && toIdx >= activeGraphicIndex) {
      activeGraphicIndex--;
    } else if (fromIdx > activeGraphicIndex && toIdx <= activeGraphicIndex) {
      activeGraphicIndex++;
    }

    notifyGraphicChange();
  }

  /** Runs a change to the active sprite's layers as one undo step. */
  function changeLayers(change: (g: Graphic) => boolean) {
    if (!activeGraphic?.isSprite()) return;
    canvasRef?.commitFloatingPaste();
    const before = createProjectSnapshot();
    if (!change(activeGraphic)) return;
    history.pushSnapshot(before);
    historyVersion++;
    notifyGraphicChange();
  }

  function selectLayer(idx: number) {
    if (!activeGraphic?.isSprite() || idx === activeGraphic.activeLayerIndex) return;
    canvasRef?.commitFloatingPaste();
    activeGraphic.activeLayerIndex = idx;
    stateVersion++;
  }

  function addLayer() {
    changeLayers((g) => g.addLayer(project.paletteOf(g)));
  }

  function duplicateLayer(idx: number) {
    changeLayers((g) => g.duplicateLayer(idx, project.paletteOf(g)));
  }

  function deleteLayer(idx: number) {
    changeLayers((g) => g.deleteLayer(idx));
  }

  function reorderLayers(fromIdx: number, toIdx: number) {
    changeLayers((g) => g.moveLayer(fromIdx, toIdx));
  }

  function toggleLayerVisibility(idx: number) {
    changeLayers((g) => {
      const layer = g.layers[idx];
      if (!layer) return false;
      layer.visible = !layer.visible;
      return true;
    });
  }

  function renameLayer(idx: number, name: string) {
    changeLayers((g) => {
      const layer = g.layers[idx];
      const newName = name.trim();
      if (!layer || !newName || newName === layer.name) return false;
      layer.name = newName;
      return true;
    });
  }

  function handleClear() {
    if (!activeGraphic || isActiveLayerHidden) return;
    canvasRef?.commitFloatingPaste();
    canvasRef?.deselect();
    pushHistorySnapshot();
    if (activeGraphic.isCharset()) {
      activeGraphic.clearChar(activeCharIndex);
    } else {
      activeGraphic.clear();
    }
    notifyGraphicChange();
  }

  function handleCopy() {
    if (!activeGraphic) return;
    const sel = canvasRef?.getSelection();
    copyFromGraphic(activeGraphic, activePalette, sel, activeCharIndex);
    clipboardHasItem = true;
  }

  function handleCopyMerged() {
    if (!activeGraphic?.isSprite()) return;
    copyMergedFromGraphic(activeGraphic, activePalette, canvasRef?.getSelection());
    clipboardHasItem = true;
  }

  function handlePaste() {
    if (!activeGraphic || isActiveLayerHidden) return;
    const item = getMemoryClipboard();
    if (!item) return;
    if (canvasRef) {
      canvasRef.startFloatingPaste(item);
    } else {
      pushHistorySnapshot();
      pasteToGraphic(activeGraphic, item, activeCharIndex, null, activePalette);
      notifyGraphicChange();
    }
  }

  function handleDeselect() {
    canvasRef?.deselect();
  }

  function handleInvert() {
    if (!activeGraphic || isActiveLayerHidden) return;
    canvasRef?.commitFloatingPaste();
    if (activeGraphic.depth !== 2) return;
    pushHistorySnapshot();
    if (activeGraphic.isCharset()) {
      activeGraphic.invertChar(activeCharIndex);
    } else {
      activeGraphic.invert();
    }
    notifyGraphicChange();
  }

  function handleShift(dx: number, dy: number) {
    if (!activeGraphic || isActiveLayerHidden) return;
    canvasRef?.commitFloatingPaste();
    pushHistorySnapshot();
    const charIdx = activeGraphic.isCharset() ? activeCharIndex : undefined;
    if (activeGraphic.shiftPixels(dx, dy, charIdx)) {
      notifyGraphicChange();
    }
  }

  function handleRotate(clockwise: boolean) {
    if (!activeGraphic || isActiveLayerHidden) return;
    canvasRef?.commitFloatingPaste();
    pushHistorySnapshot();
    const charIdx = activeGraphic.isCharset() ? activeCharIndex : undefined;
    if (activeGraphic.rotate(clockwise, charIdx)) {
      notifyGraphicChange();
    }
  }

  function handleMirrorH() {
    if (!activeGraphic || isActiveLayerHidden) return;
    canvasRef?.commitFloatingPaste();
    pushHistorySnapshot();
    const charIdx = activeGraphic.isCharset() ? activeCharIndex : undefined;
    if (activeGraphic.mirrorH(charIdx)) {
      notifyGraphicChange();
    }
  }

  function handleMirrorV() {
    if (!activeGraphic || isActiveLayerHidden) return;
    canvasRef?.commitFloatingPaste();
    pushHistorySnapshot();
    const charIdx = activeGraphic.isCharset() ? activeCharIndex : undefined;
    if (activeGraphic.mirrorV(charIdx)) {
      notifyGraphicChange();
    }
  }

  function navigateCharset(dCol: number, dRow: number) {
    if (!activeGraphic || !activeGraphic.isCharset()) return;
    if (canvasRef?.hasFloatingPaste()) {
      canvasRef.cancelFloatingPaste();
    }
    const info = activeGraphic.charsetInfo();
    if (!info) return;
    const { columns, charCount } = info;
    const numRows = Math.ceil(charCount / columns);
    const col = activeCharIndex % columns;
    const row = Math.floor(activeCharIndex / columns);

    if (dCol !== 0) {
      let newIdx = activeCharIndex + dCol;
      if (newIdx < 0) newIdx = charCount - 1;
      if (newIdx >= charCount) newIdx = 0;
      activeCharIndex = newIdx;
    } else if (dRow !== 0) {
      let newRow = row + dRow;
      if (newRow < 0) newRow = numRows - 1;
      if (newRow >= numRows) newRow = 0;
      let newIdx = newRow * columns + col;
      if (newIdx >= charCount) {
        newIdx = charCount - 1;
      }
      activeCharIndex = newIdx;
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (showHelpModal) {
      if (e.key === 'Escape') {
        e.preventDefault();
        showHelpModal = false;
      }
      return;
    }

    if (showImportModal) {
      if (e.key === 'Escape') {
        e.preventDefault();
        showImportModal = false;
        pendingImageInfo = null;
      }
      return;
    }

    if (showSaveAsModal) {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSaveAsCancel();
      }
      return;
    }

    if (e.defaultPrevented) return;

    if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;

    if (e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter') {
      if (isAdjustingTracing) {
        e.preventDefault();
        isAdjustingTracing = false;
        return;
      }
      if (canvasRef?.hasFloatingPaste()) {
        e.preventDefault();
        canvasRef.commitFloatingPaste();
        return;
      }
    }

    if (e.key === 'Escape' || e.code === 'Escape') {
      if (isAdjustingTracing) {
        e.preventDefault();
        isAdjustingTracing = false;
        return;
      }
      if (canvasRef?.hasFloatingPaste()) {
        e.preventDefault();
        canvasRef.cancelFloatingPaste();
        return;
      }
    }

    if (e.key === 'Delete' || e.key === 'Backspace' || e.code === 'Delete' || e.code === 'Backspace') {
      if (canvasRef?.hasFloatingPaste()) {
        e.preventDefault();
        canvasRef.cancelFloatingPaste();
        return;
      }
      if (canvasRef?.hasSelection()) {
        e.preventDefault();
        canvasRef.deleteSelection();
        return;
      }
      // Delete / Backspace to clear only works for characters in charsets, not for screens or sprites
      if (activeGraphic?.isCharset()) {
        e.preventDefault();
        handleClear();
      }
      return;
    }

    if (e.key === 'F1') {
      e.preventDefault();
      openHelp('workflows');
      return;
    }

    if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      openHelp('shortcuts');
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (!e.repeat && toolBeforeSpace === null && tool !== 'pan') {
        toolBeforeSpace = tool;
        tool = 'pan';
      }
      return;
    }

    const isMacUser = isMac();
    const cmd = isMacUser ? (e.metaKey || e.ctrlKey) : e.ctrlKey;

    if (cmd) {
      if (!e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
      } else if ((e.shiftKey && e.key.toLowerCase() === 'z') || e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.shiftKey) {
          saveProjectAs();
        } else {
          saveProject();
        }
      } else if (e.key.toLowerCase() === 'o') {
        e.preventDefault();
        openProject();
      } else if (e.key.toLowerCase() === 'k') {
        if (activeGraphic?.isCharset()) {
          e.preventDefault();
          handleClear();
        }
      } else if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        handleInvert();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        if (e.shiftKey && activeGraphic?.isSprite()) {
          handleCopyMerged();
        } else {
          handleCopy();
        }
      } else if (e.key.toLowerCase() === 'v') {
        e.preventDefault();
        handlePaste();
      } else if (e.key.toLowerCase() === 'd') {
        e.preventDefault();
        handleDeselect();
      }
    } else {
      if (e.key === 'Enter') {
        e.preventDefault();
        canvasRef?.commitFloatingPaste();
        return;
      }
      if (e.altKey && (e.key === '1' || e.code === 'Digit1')) {
        e.preventDefault();
        showLeftPanel = !showLeftPanel;
        return;
      }
      if (e.altKey && (e.key === '2' || e.code === 'Digit2')) {
        e.preventDefault();
        showRightPanel = !showRightPanel;
        return;
      }
      switch (e.key) {
        case 'ArrowLeft':
          if (activeGraphic?.isCharset()) {
            e.preventDefault();
            navigateCharset(-1, 0);
          }
          break;
        case 'ArrowRight':
          if (activeGraphic?.isCharset()) {
            e.preventDefault();
            navigateCharset(1, 0);
          }
          break;
        case 'ArrowUp':
          if (activeGraphic?.isCharset()) {
            e.preventDefault();
            navigateCharset(0, -1);
          }
          break;
        case 'ArrowDown':
          if (activeGraphic?.isCharset()) {
            e.preventDefault();
            navigateCharset(0, 1);
          }
          break;
        case 'w':
        case 'W':
          e.preventDefault();
          handleShift(0, -1);
          break;
        case 'a':
        case 'A':
          e.preventDefault();
          handleShift(-1, 0);
          break;
        case 's':
        case 'S':
          e.preventDefault();
          handleShift(0, 1);
          break;
        case 'd':
        case 'D':
          e.preventDefault();
          handleShift(1, 0);
          break;
        case '<':
        case ',':
          e.preventDefault();
          handleRotate(false);
          break;
        case '>':
        case '.':
          e.preventDefault();
          handleRotate(true);
          break;
        case 'h':
        case 'H':
          e.preventDefault();
          handleMirrorH();
          break;
        case 'v':
        case 'V':
          e.preventDefault();
          handleMirrorV();
          break;
        case 'm':
        case 'M': tool = 'select'; break;
        case 'b':
        case 'B':
          tool = activeGraphic?.isScreen() ? 'charColor' : 'pencil';
          break;
        case 't':
        case 'T': tool = 'char'; break;
        case 'k':
        case 'K': tool = 'cellColor'; break;
        case 'l':
        case 'L': tool = 'line'; break;
        case 'r':
        case 'R': tool = 'rectangle'; break;
        case 'c':
        case 'C': tool = 'ellipse'; break;
        case 'f':
        case 'F': tool = 'fill'; break;
        case 'i':
        case 'I': tool = 'eyedropper'; break;
        case 'p':
        case 'P': tool = 'pan'; break;
        case 'g':
        case 'G': showGrid = !showGrid; break;
        case 'x':
        case 'X': {
          if (activeGraphic?.depth === 2) {
            // In hi-res mode, slot 0 cannot be selected as primary draw slot
            break;
          }
          const temp = primary;
          primary = secondary;
          secondary = temp;
          break;
        }
        case '[': brushSize = Math.max(1, brushSize - 1); break;
        case ']': brushSize = Math.min(8, brushSize + 1); break;
        case '+':
        case '=': canvasRef?.zoomIn(); break;
        case '-': canvasRef?.zoomOut(); break;
        case '0': canvasRef?.fitToWindow(); break;
      }
    }
  }

  function handleKeyUp(e: KeyboardEvent) {
    if (e.code === 'Space') {
      if (toolBeforeSpace !== null) {
        tool = toolBeforeSpace;
        toolBeforeSpace = null;
      }
    }
  }

  onMount(() => {
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    const handleBlur = () => {
      if (toolBeforeSpace !== null) {
        tool = toolBeforeSpace;
        toolBeforeSpace = null;
      }
    };
    window.addEventListener('blur', handleBlur);
    const handleBeforeUnload = () => {
      saveNow();
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') savePendingChanges();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // Initial save to make sure default state is persisted if fresh
    saveNow();

    // Saves long strokes while they are still going, and retries failed saves
    const autoSaveInterval = setInterval(savePendingChanges, 5000);

    return () => {
      clearInterval(autoSaveInterval);
      savePendingChanges();
      clearTimeout(saveTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  });
</script>

<svelte:window
  bind:innerHeight={windowHeight}
  bind:innerWidth={windowWidth}
/>

<input
  type="file"
  accept=".pxp,.json"
  style="display: none;"
  bind:this={fileInputRef}
  onchange={handleFileSelect}
/>

<input
  type="file"
  accept="image/png,image/*"
  style="display: none;"
  bind:this={pngInputRef}
  onchange={handlePngSelect}
/>

<input
  type="file"
  accept=".csv,text/csv"
  style="display: none;"
  bind:this={csvInputRef}
  onchange={handleCsvSelect}
/>

<input
  type="file"
  accept="image/png,image/jpeg,image/jpg,image/webp"
  style="display: none;"
  bind:this={traceInputRef}
  onchange={handleTraceImageSelect}
/>

<div class="app-shell">
  <MenuBar
    canUndo={historyVersion >= 0 && history.canUndo()}
    canRedo={historyVersion >= 0 && history.canRedo()}
    canPaste={clipboardHasItem}
    canDeselect={canvasRef?.hasSelection?.() || canvasRef?.hasFloatingPaste?.()}
    canInvert={activeGraphic ? activeGraphic.depth === 2 : false}
    {showGrid}
    {showLeftPanel}
    {showRightPanel}
    onToggleLeftPanel={() => (showLeftPanel = !showLeftPanel)}
    onToggleRightPanel={() => (showRightPanel = !showRightPanel)}
    onOpenProject={openProject}
    onSaveProject={saveProject}
    onSaveProjectAs={saveProjectAs}
    onImportPng={importPng}
    onImportCsv={importCsv}
    onExportPng={exportPng}
    onExportCsv={exportCsv}
    onExportBinary={exportBinary}
    onUndo={handleUndo}
    onRedo={handleRedo}
    onCopy={handleCopy}
    onCopyMerged={handleCopyMerged}
    {hasLayers}
    onPaste={handlePaste}
    onDeselect={handleDeselect}
    isCharset={activeGraphic?.isCharset() ?? false}
    isScreen={activeGraphic?.isScreen() ?? false}
    isSprite={activeGraphic?.isSprite() ?? false}
    hasTracingImage={Boolean(activeGraphic?.tracingImage)}
    onImportTracingImage={importTracingImage}
    onClearTracingImage={clearTracingImage}
    charsets={project.graphics.filter((g) => g.isCharset())}
    currentCharsetName={activeGraphic?.isScreen() ? (project.findCharsetForScreen(activeGraphic)?.name ?? activeGraphic.screenInfo()?.charsetId) : undefined}
    onSelectCharset={(charsetId) => {
      if (activeGraphic?.isScreen() && activeGraphic.kind.kind === 'screen') {
        pushHistorySnapshot();
        activeGraphic.kind.charsetId = charsetId;
        notifyGraphicChange();
      }
    }}
    onClear={handleClear}
    onInvert={handleInvert}
    onNewSprite={addSprite}
    onNewCharset={addCharset}
    onNewScreen={addScreen}
    onApplyPreset={handleApplyPreset}
    onZoomIn={() => canvasRef?.zoomIn()}
    onZoomOut={() => canvasRef?.zoomOut()}
    onFit={() => canvasRef?.fitToWindow()}
    onToggleGrid={() => (showGrid = !showGrid)}
    onShift={handleShift}
    onRotate={handleRotate}
    onMirrorH={handleMirrorH}
    onMirrorV={handleMirrorV}
    onOpenHelp={openHelp}
  />

  <div class="main-workspace">
    <!-- Floating toggle button to restore Left Panel if collapsed -->
    {#if !showLeftPanel}
      <button
        type="button"
        class="floating-panel-toggle left-toggle"
        onclick={() => (showLeftPanel = true)}
        title="Open Tools ({shortcuts.toggleTools})"
        aria-label="Open Tools"
      >
        Tools
      </button>
    {/if}

    <!-- Left Tools Panel -->
    <aside class="panel left-panel" class:collapsed={!showLeftPanel}>
      <div class="panel-header-compact">
        <span class="panel-header-title">Tools</span>
        <button
          type="button"
          class="panel-collapse-btn"
          onclick={() => (showLeftPanel = false)}
          title="Collapse Tools ({shortcuts.toggleTools})"
          aria-label="Collapse Tools"
        >
          ◀
        </button>
      </div>
      <ToolsPanel
        bind:tool
        bind:brushShape
        bind:brushSize
        bind:fillMode
        {hasLayers}
        canInvert={activeGraphic ? activeGraphic.depth === 2 : false}
        isScreen={activeGraphic?.isScreen() ?? false}
        isCharset={activeGraphic?.isCharset() ?? false}
        hasTracingImage={Boolean(activeGraphic?.tracingImage)}
        isAdjustingTracing={isAdjustingTracing}
        tracingOpacity={activeGraphic?.tracingImage?.opacity ?? 0.5}
        onToggleAdjustTracing={() => (isAdjustingTracing = !isAdjustingTracing)}
        onClearTracingImage={clearTracingImage}
        onImportTracingImage={importTracingImage}
        onTracingOpacityChange={handleTracingOpacityChange}
        onClear={handleClear}
        onInvert={handleInvert}
        onShift={handleShift}
        onRotate={handleRotate}
        onMirrorH={handleMirrorH}
        onMirrorV={handleMirrorV}
      />
    </aside>

    <!-- Center Drawing Canvas -->
    <main class="canvas-area">
      {#if activeGraphic}
        <Canvas
          bind:this={canvasRef}
          {project}
          graphic={activeGraphic}
          palette={activePalette}
          projectRevision={stateVersion}
          bind:tool
          {brushShape}
          {brushSize}
          {fillMode}
          bind:primary
          bind:secondary
          bind:activeCharIndex
          bind:zoomIndex
          {showGrid}
          bind:isAdjustingTracing={isAdjustingTracing}
          onSnapshot={pushHistorySnapshot}
          onPixelChange={markDirty}
          onColorChange={notifyGraphicChange}
          onStrokeEnd={() => {
            stateVersion++;
          }}
          onHoverChange={(pt) => (hoverPt = pt)}
          onClear={handleClear}
          onShowLayer={() => activeGraphic && toggleLayerVisibility(activeGraphic.activeLayerIndex)}
          onTracingChange={() => {
            stateVersion++;
            markDirty();
          }}
        />
      {/if}
    </main>

    <!-- Floating toggle button to restore Right Panel if collapsed -->
    {#if !showRightPanel}
      <button
        type="button"
        class="floating-panel-toggle right-toggle"
        onclick={() => (showRightPanel = true)}
        title="Open Properties ({shortcuts.toggleProperties})"
        aria-label="Open Properties"
      >
        Properties
      </button>
    {/if}

    <!-- Right Side Panels (Palette & Graphics) -->
    <aside class="panel right-panel" class:collapsed={!showRightPanel}>
      <div class="panel-header-compact">
        <span class="panel-header-title">Properties</span>
        <button
          type="button"
          class="panel-collapse-btn"
          onclick={() => (showRightPanel = false)}
          title="Collapse Properties ({shortcuts.toggleProperties})"
          aria-label="Collapse Properties"
        >
          ▶
        </button>
      </div>

      <div class="right-panel-content">
        <PalettePanel
          graphic={activeGraphic ?? lastActiveGraphic}
          palette={activePalette}
          projectRevision={stateVersion}
          bind:primary
          bind:secondary
          onBeforeChange={pushHistorySnapshot}
          onColorChange={notifyGraphicChange}
          onPaletteSelect={handlePaletteSelect}
        />
        <div class="panel-divider"></div>
        <GraphicsPanel
          {project}
          projectRevision={stateVersion}
          bind:active={activeGraphicIndex}
          onBeforeChange={pushHistorySnapshot}
          onGraphicChange={notifyGraphicChange}
          onBppChange={handleBppChange}
          onAddSprite={addSprite}
          onAddCharset={addCharset}
          onAddScreen={addScreen}
          onDuplicateGraphic={duplicateGraphic}
          onDeleteGraphic={deleteGraphic}
          onReorderGraphics={reorderGraphics}
        >
          {#snippet layers()}
            {#if activeGraphic?.isSprite()}
              <LayersPanel
                {project}
                graphic={activeGraphic}
                projectRevision={stateVersion}
                onSelect={selectLayer}
                onAdd={addLayer}
                onDuplicate={duplicateLayer}
                onDelete={deleteLayer}
                onReorder={reorderLayers}
                onToggleVisibility={toggleLayerVisibility}
                onRename={renameLayer}
              />
            {/if}
          {/snippet}
        </GraphicsPanel>
      </div>
    </aside>
  </div>

  <StatusBar
    graphic={activeGraphic}
    palette={activePalette}
    projectRevision={stateVersion}
    {hoverPt}
    zoom={currentZoom}
    {isDirty}
    {saveStatus}
    {activeCharIndex}
  />

  {#if showSaveAsModal}
    <div
      class="modal-backdrop"
      onclick={handleSaveAsCancel}
      onkeydown={(e) => { if (e.key === 'Escape') handleSaveAsCancel(); }}
      role="presentation"
    >
      <div
        class="modal-card save-as-modal"
        onclick={(e) => e.stopPropagation()}
        onkeydown={(e) => e.stopPropagation()}
        role="dialog"
        tabindex="-1"
        aria-modal="true"
        aria-labelledby="save-as-title"
      >
        <div class="modal-header">
          <h3 id="save-as-title" class="modal-title">Save As</h3>
          <button type="button" class="modal-close-btn" onclick={handleSaveAsCancel} aria-label="Close">✕</button>
        </div>
        <form onsubmit={handleSaveAsSubmit}>
          <div class="modal-body">
            <label for="save-as-filename" class="modal-label">Filename:</label>
            <div class="input-with-ext">
              <input
                id="save-as-filename"
                type="text"
                class="modal-input"
                bind:value={saveAsInputName}
                placeholder="my_graphic"
              />
              <span class="file-ext">.pxp</span>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="dialog-btn dialog-btn-secondary" onclick={handleSaveAsCancel}>Cancel</button>
            <button type="submit" class="dialog-btn dialog-btn-primary">Save</button>
          </div>
        </form>
      </div>
    </div>
  {/if}

  <HelpModal
    open={showHelpModal}
    bind:activeTab={activeHelpTab}
    onClose={() => (showHelpModal = false)}
  />

  <ImportModal
    open={showImportModal}
    imageInfo={pendingImageInfo}
    onImport={handleImportConfirm}
    onClose={() => {
      showImportModal = false;
      pendingImageInfo = null;
    }}
  />
</div>

<style>
  .app-shell {
    display: flex;
    flex-direction: column;
    width: 100vw;
    height: 100vh;
    background: var(--color-bg-base);
    color: var(--color-text-primary);
    overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", sans-serif;
  }
  .main-workspace {
    display: flex;
    flex: 1;
    overflow: hidden;
    position: relative;
    background: #141418;
  }
  .panel {
    background: #19191f;
    border-color: rgba(255, 255, 255, 0.08);
    z-index: 10;
  }
  .left-panel {
    flex: 0 0 132px;
    width: 132px;
    min-width: 132px;
    border-right: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.16) transparent;
  }
  .left-panel.collapsed {
    display: none;
  }
  .right-panel {
    flex: 0 0 275px;
    width: 275px;
    min-width: 275px;
    border-left: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .right-panel.collapsed {
    display: none;
  }
  .panel-divider {
    height: 1px;
    background: rgba(255, 255, 255, 0.08);
    margin: 2px 0;
    flex-shrink: 0;
  }

  .panel-header-compact {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 5px 8px;
    background: rgba(18, 18, 22, 0.95);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    flex-shrink: 0;
  }
  .panel-header-title {
    font-size: 10px;
    font-weight: 600;
    color: #8e8e93;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .panel-collapse-btn {
    background: transparent;
    border: none;
    color: #8e8e93;
    padding: 2px 6px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 10px;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: all 0.12s ease;
  }
  .panel-collapse-btn:hover {
    background: rgba(255, 255, 255, 0.08);
    color: #ffffff;
  }
  .floating-panel-toggle {
    position: absolute;
    top: 10px;
    background: rgba(30, 30, 38, 0.85);
    backdrop-filter: blur(20px) saturate(180%);
    -webkit-backdrop-filter: blur(20px) saturate(180%);
    border: 1px solid rgba(255, 255, 255, 0.14);
    color: #f5f5f7;
    font-size: 11px;
    font-weight: 500;
    padding: 5px 11px;
    border-radius: 999px;
    cursor: pointer;
    z-index: 60;
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
    transition: all 0.15s ease;
  }
  .floating-panel-toggle:hover {
    background: rgba(45, 45, 56, 0.95);
    border-color: rgba(10, 132, 255, 0.5);
    color: #ffffff;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.55);
  }
  .left-toggle {
    left: 10px;
  }
  .right-toggle {
    right: 10px;
  }
  .right-panel-content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: rgba(255, 255, 255, 0.16) transparent;
  }

  .canvas-area {
    flex: 1;
    position: relative;
    background: #141418;
    min-width: 0;
  }
  .modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.55);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 1000;
  }
  .modal-card {
    background: rgba(36, 36, 44, 0.94);
    backdrop-filter: blur(30px) saturate(190%);
    -webkit-backdrop-filter: blur(30px) saturate(190%);
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 12px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.7), 0 0 0 1px rgba(0, 0, 0, 0.3);
    width: 380px;
    max-width: 90vw;
    overflow: hidden;
    color: #f5f5f7;
  }
  .modal-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 12px 18px;
    background: rgba(255, 255, 255, 0.03);
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .modal-title {
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    color: #ffffff;
    letter-spacing: -0.1px;
  }
  .modal-close-btn {
    background: transparent;
    border: none;
    color: #8e8e93;
    font-size: 14px;
    cursor: pointer;
    padding: 3px 6px;
    border-radius: 4px;
    transition: all 0.12s ease;
  }
  .modal-close-btn:hover {
    color: #ffffff;
    background: rgba(255, 255, 255, 0.1);
  }
  .modal-body {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .modal-label {
    font-size: 12px;
    color: #a1a1a6;
    font-weight: 500;
  }
  .input-with-ext {
    display: flex;
    align-items: center;
    background: rgba(0, 0, 0, 0.35);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 6px;
    overflow: hidden;
    transition: border-color 0.15s, box-shadow 0.15s;
  }
  .input-with-ext:focus-within {
    border-color: #0a84ff;
    box-shadow: 0 0 0 3px rgba(10, 132, 255, 0.3);
  }
  .modal-input {
    flex: 1;
    background: transparent;
    border: none;
    padding: 8px 12px;
    color: #ffffff;
    font-size: 13px;
    outline: none;
  }
  .file-ext {
    padding-right: 12px;
    color: #8e8e93;
    font-size: 12px;
    font-family: ui-monospace, monospace;
    user-select: none;
  }
  .modal-footer {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding: 12px 18px;
    background: rgba(255, 255, 255, 0.02);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
  }
  .dialog-btn {
    padding: 6px 16px;
    border-radius: 6px;
    font-size: 12px;
    font-weight: 500;
    cursor: pointer;
    border: 1px solid transparent;
    transition: all 0.15s ease;
  }
  .dialog-btn-secondary {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(255, 255, 255, 0.12);
    color: #f5f5f7;
  }
  .dialog-btn-secondary:hover {
    background: rgba(255, 255, 255, 0.15);
  }
  .dialog-btn-primary {
    background: #0a84ff;
    border-color: rgba(255, 255, 255, 0.2);
    color: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
  }
  .dialog-btn-primary:hover {
    background: #0071e3;
  }
</style>
