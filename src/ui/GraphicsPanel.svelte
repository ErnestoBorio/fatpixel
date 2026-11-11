<script lang="ts">
  import type { Project } from '../model/project';
  import type { Palette } from '../model/palette';
  import type { Graphic } from '../model/graphic';
  import { slotColor } from '../model/render';
  import { CHARSET_PRESETS, type CharsetPresetType } from '../model/defaultCharset';

  let {
    project,
    active = $bindable(0),
    projectRevision = 0,
    onBeforeChange,
    onGraphicChange,
    onAddSprite,
    onAddCharset,
    onAddScreen,
    onDuplicateGraphic,
    onDeleteGraphic,
    onReorderGraphics,
  } = $props<{
    project: Project;
    active: number;
    projectRevision?: number;
    onBeforeChange?: () => void;
    onGraphicChange?: () => void;
    onAddSprite?: () => void;
    onAddCharset?: (preset?: CharsetPresetType) => void;
    onAddScreen?: () => void;
    onDuplicateGraphic?: (idx: number) => void;
    onDeleteGraphic?: (idx: number) => void;
    onReorderGraphics?: (fromIdx: number, toIdx: number) => void;
  }>();

  let showCharsetMenu = $state(false);

  let activeGraphic = $derived.by(() => {
    projectRevision;
    return project.graphics[active];
  });

  let activeBpp = $derived.by(() => {
    projectRevision;
    return activeGraphic?.bpp;
  });
  let activeAspect = $derived.by(() => {
    projectRevision;
    return activeGraphic?.pixelAspectRatio;
  });
  let activeWidth = $derived.by(() => {
    projectRevision;
    return activeGraphic?.width;
  });
  let activeHeight = $derived.by(() => {
    projectRevision;
    return activeGraphic?.height;
  });
  let activeName = $derived.by(() => {
    projectRevision;
    return activeGraphic?.name;
  });
  let activePalette = $derived.by(() => {
    projectRevision;
    return activeGraphic ? project.paletteOf(activeGraphic) : undefined;
  });

  let draggedIdx = $state<number | null>(null);
  let dropInsertPos = $state<number | null>(null);
  let listElem: HTMLDivElement | null = $state(null);

  function handleDragStart(e: DragEvent, idx: number) {
    draggedIdx = idx;
    dropInsertPos = null;
    if (e.dataTransfer) {
      e.dataTransfer.setData('text/plain', String(idx));
      e.dataTransfer.effectAllowed = 'move';
    }
  }

  function handleDragOver(e: DragEvent, idx: number) {
    if (draggedIdx === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const isTop = rect.height > 0
      ? (e.clientY - rect.top) < rect.height / 2
      : (e.clientY ? e.clientY < (idx + 0.5) * 40 : idx < draggedIdx);
    dropInsertPos = isTop ? idx : idx + 1;
  }

  function handleListDragOver(e: DragEvent) {
    if (draggedIdx === null) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    if (listElem) {
      const items = listElem.querySelectorAll('.graphic-item');
      if (items.length > 0) {
        const lastItem = items[items.length - 1];
        const lastRect = lastItem.getBoundingClientRect();
        if (lastRect.bottom > 0 && e.clientY > lastRect.bottom) {
          dropInsertPos = project.graphics.length;
        } else if (items[0].getBoundingClientRect().top > 0 && e.clientY < items[0].getBoundingClientRect().top) {
          dropInsertPos = 0;
        }
      }
    }
  }

  function handleContainerDragLeave(e: DragEvent) {
    const frame = e.currentTarget as HTMLElement;
    if (!frame.contains(e.relatedTarget as Node)) {
      dropInsertPos = null;
    }
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (
      draggedIdx !== null &&
      dropInsertPos !== null &&
      dropInsertPos !== draggedIdx &&
      dropInsertPos !== draggedIdx + 1
    ) {
      const toIdx = dropInsertPos > draggedIdx ? dropInsertPos - 1 : dropInsertPos;
      onReorderGraphics?.(draggedIdx, toIdx);
    }
    draggedIdx = null;
    dropInsertPos = null;
  }

  function handleDragEnd() {
    draggedIdx = null;
    dropInsertPos = null;
  }

  function drawThumbnail(
    canvas: HTMLCanvasElement,
    params: { graphic: Graphic; pal: Palette; rev: number }
  ) {
    function render(p: { graphic: Graphic; pal: Palette; rev: number }) {
      const { graphic, pal } = p;
      const w = graphic.width;
      const h = graphic.height;
      const aspect = graphic.pixelMode === 'wide' ? 2 : 1;
      const targetW = Math.round(w * aspect);
      const targetH = h;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const bg = slotColor(graphic, pal, 0);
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
              if (val !== null && val !== 0 && graphic.transparentSlot !== val) {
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

      if (graphic.isScreen()) {
        const info = graphic.screenInfo();
        const cols = info?.columns ?? 40;
        const rows = info?.rows ?? 25;
        const linkedCs = project.findCharsetForScreen(graphic);
        const cw = linkedCs?.width ?? 8;
        const ch = linkedCs?.height ?? 8;
        const aspect = (linkedCs?.pixelAspectRatio === '2:1' || graphic.pixelAspectRatio === '2:1') ? 2 : 1;
        const fullW = cols * cw * aspect;
        const fullH = rows * ch;
        const targetW = 40;
        const targetH = Math.max(16, Math.min(32, Math.round((targetW * fullH) / fullW)));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const bg = slotColor(graphic, pal, 0);
        ctx.fillStyle = `rgb(${bg.r},${bg.g},${bg.b})`;
        ctx.fillRect(0, 0, targetW, targetH);

        const cellW = targetW / cols;
        const cellH = targetH / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const charCode = graphic.getScreenChar(c, r);
            if (charCode === 32 || charCode === 0) continue;
            const col1 = graphic.getScreenCellColor(c, r, 1);
            const rgb = pal.colors[col1] ?? bg;
            ctx.fillStyle = `rgb(${rgb.r},${rgb.g},${rgb.b})`;
            ctx.fillRect(c * cellW, r * cellH, Math.max(1, cellW), Math.max(1, cellH));
          }
        }
        return;
      }

      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const val = graphic.isCharset()
            ? graphic.getCharPixel(displayChar, x, y)
            : graphic.get(x, y);
          if (val === null || val === 0 || graphic.transparentSlot === val) continue;
          const col = slotColor(graphic, pal, val);
          ctx.fillStyle = `rgb(${col.r},${col.g},${col.b})`;
          ctx.fillRect(x * aspect, y, aspect, 1);
        }
      }
    }
    render(params);
    return {
      update(newParams: { graphic: Graphic; pal: Palette; rev: number }) {
        render(newParams);
      },
    };
  }

  function graphicSubtext(g: Graphic, _rev: number): string {
    const bpp = g.bpp;
    const aspect = g.pixelAspectRatio;
    if (g.isScreen()) {
      const info = g.screenInfo();
      return `${info?.columns ?? 40}×${info?.rows ?? 25} chars · ${bpp}bpp (Screen)`;
    }
    return `${g.width}×${g.height} · ${bpp}bpp (${aspect})`;
  }
</script>

<svelte:window onclick={() => { if (showCharsetMenu) showCharsetMenu = false; }} />

<div class="graphics-panel">
  <!-- Active graphic properties (top of panel) -->
  {#if activeGraphic}
    <div class="properties-section">
      <div class="section-label">Graphic Properties</div>
      <div class="field-row">
        <span class="label">Name:</span>
        <input
          type="text"
          value={activeName}
          class="text-input"
          oninput={(e) => {
            const val = (e.target as HTMLInputElement).value;
            if (activeGraphic) {
              const oldName = activeGraphic.name;
              activeGraphic.name = val;
              if (activeGraphic.isCharset()) {
                for (const g of project.graphics) {
                  if (g.isScreen() && g.kind.kind === 'screen' && g.kind.charsetId === oldName) {
                    g.kind.charsetId = val;
                  }
                }
              }
            }
          }}
          onchange={() => {
            onGraphicChange?.();
          }}
        />
      </div>

      <!-- Depth (BPP) -->
      <div class="field-row">
        <span class="label">BPP:</span>
        <div class="button-group bpp-buttons">
          {#each [1, 2, 3, 4, 8] as bppVal}
            {@const palCount = activePalette?.colors.length ?? 16}
            {@const reqColors = bppVal === 8 ? 256 : (1 << bppVal)}
            {@const isDisabled = reqColors > palCount || bppVal >= palCount}
            <button
              class="toggle-btn bpp-btn {activeBpp === bppVal ? 'active' : ''} {isDisabled ? 'disabled' : ''}"
              disabled={isDisabled}
              title={isDisabled
                ? `Disabled: Requires a palette with more than ${bppVal} colors`
                : `${bppVal} bpp (${bppVal === 8 ? '256 colors' : `${1 << bppVal} colors`})`}
              onclick={() => {
                if (isDisabled || activeGraphic.bpp === bppVal) return;
                onBeforeChange?.();
                activeGraphic.setBpp(bppVal as any);
                onGraphicChange?.();
              }}
            >
              {bppVal}
            </button>
          {/each}
        </div>
      </div>

      <!-- Pixel Aspect Ratio -->
      <div class="field-row">
        <span class="label">Aspect:</span>
        <div class="button-group aspect-buttons">
          {#each ['1:1', '2:1'] as ratioVal}
            <button
              class="toggle-btn ratio-btn {activeAspect === ratioVal ? 'active' : ''}"
              title="{ratioVal === '1:1' ? '1:1 Square pixels' : '2:1 Wide/Fat pixels'}"
              onclick={() => {
                if (activeGraphic.pixelAspectRatio === ratioVal) return;
                onBeforeChange?.();
                activeGraphic.setPixelAspectRatio(ratioVal as any);
                onGraphicChange?.();
              }}
            >
              {ratioVal}
            </button>
          {/each}
        </div>
      </div>

      {#if activeGraphic.isSprite()}

        <div class="field-row">
          <span class="label">Size:</span>
          <div class="dim-inputs">
            <span>W:</span>
            <input
              type="number"
              min="1"
              max="256"
              value={activeWidth}
              class="num-input"
              onchange={(e) => {
                const input = e.target as HTMLInputElement;
                const val = parseInt(input.value, 10);
                if (val > 0 && val !== activeGraphic.width) {
                  onBeforeChange?.();
                  activeGraphic.resize(val, activeGraphic.height);
                  onGraphicChange?.();
                }
              }}
              onkeydown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
            <span>H:</span>
            <input
              type="number"
              min="1"
              max="256"
              value={activeHeight}
              class="num-input"
              onchange={(e) => {
                const input = e.target as HTMLInputElement;
                const val = parseInt(input.value, 10);
                if (val > 0 && val !== activeGraphic.height) {
                  onBeforeChange?.();
                  activeGraphic.resize(activeGraphic.width, val);
                  onGraphicChange?.();
                }
              }}
              onkeydown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              }}
            />
          </div>
        </div>
      {:else if activeGraphic.isCharset()}
        {@const info = activeGraphic.charsetInfo()}
        {#if info}
          <div class="field-row">
            <span class="label">Char:</span>
            <div class="dim-inputs">
              <span>W:</span>
              <input
                type="number"
                min="1"
                max="256"
                value={activeWidth}
                class="num-input"
                title="Character width"
                onchange={(e) => {
                  const input = e.target as HTMLInputElement;
                  const val = parseInt(input.value, 10);
                  if (val > 0 && val !== info.charWidth) {
                    onBeforeChange?.();
                    activeGraphic.resizeCharset(val, info.charHeight);
                    onGraphicChange?.();
                  }
                }}
                onkeydown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
              <span>H:</span>
              <input
                type="number"
                min="1"
                max="256"
                value={activeHeight}
                class="num-input"
                title="Character height"
                onchange={(e) => {
                  const input = e.target as HTMLInputElement;
                  const val = parseInt(input.value, 10);
                  if (val > 0 && val !== info.charHeight) {
                    onBeforeChange?.();
                    activeGraphic.resizeCharset(info.charWidth, val);
                    onGraphicChange?.();
                  }
                }}
                onkeydown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
            </div>
          </div>
          <div class="presets-row">
            <span class="charset-info-badge">{info.charCount} chars · {info.columns} cols · {activeGraphic.sheetWidth()}×{activeGraphic.sheetHeight()} sheet</span>
          </div>
        {/if}
      {:else if activeGraphic.isScreen()}
        {@const info = activeGraphic.screenInfo()}
        {#if info}
          {@const linkedCs = project.findCharsetForScreen(activeGraphic)}
          <!-- Linked Charset selector -->
          <div class="field-row">
            <span class="label">Charset:</span>
            <select
              class="charset-select"
              value={linkedCs?.name ?? info.charsetId ?? ''}
              onchange={(e) => {
                const val = (e.target as HTMLSelectElement).value;
                onBeforeChange?.();
                if (activeGraphic.kind.kind === 'screen') {
                  activeGraphic.kind.charsetId = val || undefined;
                }
                onGraphicChange?.();
              }}
            >
              {#each project.graphics.filter((g: Graphic) => g.isCharset()) as cs}
                <option value={cs.name}>{cs.name}</option>
              {/each}
              {#if project.graphics.filter((g: Graphic) => g.isCharset()).length === 0}
                <option value="">(No Charset in Project)</option>
              {/if}
            </select>
          </div>

          <!-- Screen Dimensions (Columns x Rows) -->
          <div class="field-row">
            <span class="label">Chars:</span>
            <div class="dim-inputs">
              <span>Cols:</span>
              <input
                type="number"
                min="1"
                max="256"
                value={info.columns}
                class="num-input"
                title="Screen columns (characters across)"
                onchange={(e) => {
                  const input = e.target as HTMLInputElement;
                  const val = parseInt(input.value, 10);
                  if (val > 0 && val !== info.columns) {
                    onBeforeChange?.();
                    activeGraphic.resizeScreen(val, info.rows);
                    onGraphicChange?.();
                  }
                }}
                onkeydown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
              <span>Rows:</span>
              <input
                type="number"
                min="1"
                max="256"
                value={info.rows}
                class="num-input"
                title="Screen rows (characters down)"
                onchange={(e) => {
                  const input = e.target as HTMLInputElement;
                  const val = parseInt(input.value, 10);
                  if (val > 0 && val !== info.rows) {
                    onBeforeChange?.();
                    activeGraphic.resizeScreen(info.columns, val);
                    onGraphicChange?.();
                  }
                }}
                onkeydown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
                }}
              />
            </div>
          </div>
        {/if}
      {/if}
    </div>
  {:else}
    <div class="properties-section empty-props">
      <div class="section-label">Graphic Properties</div>
      <div class="empty-hint">No graphic selected</div>
    </div>
  {/if}

  <div class="divider"></div>

  <!-- Graphics View (bottom of panel, taking all remaining space) -->
  <div class="graphics-view-section">
    <div class="header">
      <div class="header-title-row">
        <span class="title">Graphics</span>
        <span class="count-pill">{project.graphics.length}</span>
      </div>
      <div class="add-buttons">
        <button class="add-btn" onclick={() => onAddSprite?.()} title="Add new C64 Sprite (24×21, 1 bpp)">
          +Sprite
        </button>
        <div class="charset-add-group">
          <button
            class="add-btn charset-main-btn"
            onclick={() => onAddCharset?.('c64_upper')}
            title="Add new C64 Charset (8×8, 256 chars)"
          >
            +Charset
          </button>
          <button
            class="add-btn charset-arrow-btn {showCharsetMenu ? 'active' : ''}"
            onclick={(e) => {
              e.stopPropagation();
              showCharsetMenu = !showCharsetMenu;
            }}
            title="Choose Charset preset (C64 PETSCII Upper, C64 PETSCII Lower, CP437, Blank)"
          >
            ▾
          </button>
          {#if showCharsetMenu}
            <div class="charset-preset-menu" role="menu">
              {#each CHARSET_PRESETS as preset}
                <button
                  class="preset-item"
                  onclick={(e) => {
                    e.stopPropagation();
                    onAddCharset?.(preset.id);
                    showCharsetMenu = false;
                  }}
                  title={preset.description}
                >
                  <span class="preset-name">{preset.label}</span>
                  <span class="preset-dim">{preset.width}×{preset.height}</span>
                </button>
              {/each}
            </div>
          {/if}
        </div>
        <button class="add-btn" onclick={() => onAddScreen?.()} title="Add new Screen (e.g. 40×25 chars)">
          +Screen
        </button>
      </div>
    </div>

    <!-- Framed Layers List (Photoshop-style container) -->
    <div
      class="graphics-frame"
      ondragleave={handleContainerDragLeave}
      ondrop={handleDrop}
      role="region"
      aria-label="Graphics list"
    >
      <div
        class="graphics-list"
        role="list"
        bind:this={listElem}
        ondragover={handleListDragOver}
        ondrop={handleDrop}
      >
        {#each project.graphics as g, idx (g)}
          {@const isActive = active === idx}
          {@const isDropBefore = dropInsertPos === idx && dropInsertPos !== draggedIdx && dropInsertPos !== (draggedIdx ?? -1) + 1}
          {@const isDropAfter = idx === project.graphics.length - 1 && dropInsertPos === project.graphics.length && dropInsertPos !== draggedIdx && dropInsertPos !== (draggedIdx ?? -1) + 1}
          <div
            class="graphic-item {isActive ? 'active' : ''} {draggedIdx === idx ? 'dragging' : ''} {isDropBefore ? 'drop-before' : ''} {isDropAfter ? 'drop-after' : ''}"
            draggable="true"
            ondragstart={(e) => handleDragStart(e, idx)}
            ondragover={(e) => handleDragOver(e, idx)}
            ondrop={handleDrop}
            ondragend={handleDragEnd}
            role="listitem"
          >
            <button class="select-btn" onclick={() => (active = idx)} title={g.name}>
              <div class="thumb-container {isActive ? 'active-thumb' : ''}">
                <canvas
                  class="thumb-canvas"
                  use:drawThumbnail={{ graphic: g, pal: project.paletteOf(g), rev: projectRevision }}
                ></canvas>
              </div>
              <div class="graphic-meta">
                <span class="name">{g.name}</span>
                <span class="subtext">
                  {graphicSubtext(g, projectRevision)}
                </span>
              </div>
            </button>

            <div class="actions">
              <button
                class="icon-btn"
                title="Duplicate (Undoable)"
                onclick={() => onDuplicateGraphic?.(idx)}
              >
                ⧉
              </button>
              {#if project.graphics.length > 1}
                <button
                  class="icon-btn delete-btn"
                  title="Delete (Undoable)"
                  onclick={() => onDeleteGraphic?.(idx)}
                >
                  ×
                </button>
              {/if}
            </div>
          </div>
        {/each}
      </div>
    </div>
  </div>
</div>

<style>
  .graphics-panel {
    padding: 8px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    color: #e5e5ea;
    font-size: 12px;
    user-select: none;
  }
  .properties-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex-shrink: 0;
    box-sizing: border-box;
  }
  .presets-row {
    display: flex;
    margin-left: 46px;
  }
  .divider {
    height: 1px;
    background: rgba(255, 255, 255, 0.08);
    margin: 2px 0;
    flex-shrink: 0;
  }
  .graphics-view-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-shrink: 0;
  }
  .header-title-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .title {
    font-weight: 600;
    font-size: 12px;
    color: #ffffff;
    letter-spacing: -0.1px;
  }
  .count-pill {
    background: rgba(255, 255, 255, 0.08);
    color: #a1a1a6;
    font-size: 9px;
    font-weight: 600;
    padding: 1px 6px;
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    font-family: ui-monospace, monospace;
  }
  .add-buttons {
    display: flex;
    gap: 4px;
  }
  .add-btn {
    padding: 3px 8px;
    background: rgba(10, 132, 255, 0.12);
    border: 1px solid rgba(10, 132, 255, 0.3);
    color: #5ac8fa;
    border-radius: 999px;
    font-size: 10px;
    font-weight: 500;
    cursor: pointer;
    white-space: nowrap;
    transition: all 0.12s ease;
  }
  .add-btn:hover {
    background: rgba(10, 132, 255, 0.25);
    color: #ffffff;
    border-color: rgba(10, 132, 255, 0.5);
  }
  .charset-add-group {
    position: relative;
    display: inline-flex;
    align-items: center;
  }
  .charset-main-btn {
    border-top-right-radius: 0;
    border-bottom-right-radius: 0;
    border-right: none;
    padding-right: 5px;
  }
  .charset-arrow-btn {
    border-top-left-radius: 0;
    border-bottom-left-radius: 0;
    padding: 3px 5px;
    font-size: 8px;
    line-height: 1;
  }
  .charset-arrow-btn.active {
    background: rgba(10, 132, 255, 0.35);
    color: #ffffff;
    border-color: rgba(10, 132, 255, 0.6);
  }
  .charset-preset-menu {
    position: absolute;
    top: calc(100% + 4px);
    left: 0;
    background: #1c1c1e;
    border: 1px solid rgba(255, 255, 255, 0.15);
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
    display: flex;
    flex-direction: column;
    padding: 4px;
    z-index: 1000;
    min-width: 220px;
  }
  .preset-item {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: transparent;
    border: none;
    color: #e5e5ea;
    padding: 6px 8px;
    font-size: 11px;
    border-radius: 4px;
    cursor: pointer;
    text-align: left;
    transition: background 0.1s ease;
  }
  .preset-item:hover {
    background: rgba(10, 132, 255, 0.25);
    color: #ffffff;
  }
  .preset-name {
    font-weight: 500;
  }
  .preset-dim {
    font-size: 10px;
    color: #8e8e93;
    font-family: ui-monospace, monospace;
    margin-left: 8px;
  }
  /* macOS Frame / Sidebar List */
  .graphics-frame {
    display: flex;
    flex-direction: column;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
    overflow: hidden;
  }
  .graphics-list {
    display: flex;
    flex-direction: column;
    padding: 3px 0;
  }
  .graphic-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    background: transparent;
    border-bottom: 1px solid rgba(255, 255, 255, 0.04);
    padding: 5px 8px;
    margin: 1px 3px;
    border-radius: 6px;
    cursor: grab;
    transition: all 0.12s ease;
    user-select: none;
    position: relative;
  }
  .graphic-item:last-child {
    border-bottom: none;
  }
  .graphic-item:hover:not(.active) {
    background: rgba(255, 255, 255, 0.06);
  }
  .graphic-item.active {
    background: #0a84ff;
    color: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  }
  .graphic-item.dragging {
    opacity: 0.35;
    cursor: grabbing;
  }
  /* Drop insertion indicator line in the space between graphics */
  .graphic-item.drop-before::before,
  .graphic-item.drop-after::before {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    height: 2px;
    background: #00d2ff;
    border-radius: 1px;
    box-shadow: 0 0 6px rgba(0, 210, 255, 0.8), 0 0 12px rgba(0, 210, 255, 0.4);
    z-index: 20;
    pointer-events: none;
  }
  .graphic-item.drop-before::before {
    top: -2px;
  }
  .graphic-item.drop-after::before {
    bottom: -2px;
  }

  /* Circular terminal dot on the insertion line */
  .graphic-item.drop-before::after,
  .graphic-item.drop-after::after {
    content: '';
    position: absolute;
    left: 1px;
    width: 6px;
    height: 6px;
    background: #00d2ff;
    border: 1.5px solid #0d0d12;
    border-radius: 50%;
    box-shadow: 0 0 6px rgba(0, 210, 255, 1);
    z-index: 21;
    pointer-events: none;
  }
  .graphic-item.drop-before::after {
    top: -4px;
  }
  .graphic-item.drop-after::after {
    bottom: -4px;
  }
  .select-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    background: none;
    border: none;
    color: inherit;
    font-size: 11px;
    cursor: pointer;
    text-align: left;
    padding: 0;
    flex: 1;
    min-width: 0;
  }
  .thumb-container {
    width: 28px;
    height: 28px;
    min-width: 28px;
    background: #0d0d12;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 5px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.3);
  }
  .thumb-container.active-thumb {
    border-color: rgba(255, 255, 255, 0.4);
  }
  .thumb-canvas {
    max-width: 26px;
    max-height: 26px;
    image-rendering: pixelated;
  }
  .graphic-meta {
    display: flex;
    flex-direction: column;
    gap: 1px;
    min-width: 0;
    flex: 1;
  }
  .name {
    font-weight: 500;
    color: #e5e5ea;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: 11px;
  }
  .graphic-item.active .name {
    color: #ffffff;
    font-weight: 600;
  }
  .subtext {
    font-size: 9px;
    color: #8e8e93;
    font-family: ui-monospace, monospace;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .graphic-item.active .subtext {
    color: rgba(255, 255, 255, 0.85);
  }
  .actions {
    display: flex;
    gap: 2px;
    flex-shrink: 0;
    opacity: 0.8;
  }
  .graphic-item:hover .actions,
  .graphic-item.active .actions {
    opacity: 1;
  }
  .icon-btn {
    background: none;
    border: none;
    color: #a1a1a6;
    cursor: pointer;
    font-size: 12px;
    padding: 2px 4px;
    border-radius: 4px;
    transition: all 0.12s ease;
  }
  .graphic-item.active .icon-btn {
    color: rgba(255, 255, 255, 0.9);
  }
  .icon-btn:hover {
    color: #fff;
    background: rgba(255, 255, 255, 0.15);
  }
  .delete-btn:hover {
    color: #ff453a;
    background: rgba(255, 69, 58, 0.2);
  }
  .section-label {
    font-weight: 600;
    font-size: 10px;
    color: #8e8e93;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  .field-row {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .label {
    color: #8e8e93;
    font-size: 11px;
    width: 40px;
  }
  .text-input {
    flex: 1;
    background: rgba(0, 0, 0, 0.35);
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: #ffffff;
    padding: 4px 7px;
    border-radius: 6px;
    font-size: 11px;
    outline: none;
    transition: all 0.12s ease;
  }
  .text-input:focus {
    border-color: #0a84ff;
    box-shadow: 0 0 0 2px rgba(10, 132, 255, 0.3);
  }
  /* macOS Segmented Control */
  .button-group {
    display: flex;
    background: rgba(0, 0, 0, 0.35);
    padding: 2px;
    border-radius: 7px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    gap: 2px;
    flex: 1;
  }
  .toggle-btn {
    flex: 1;
    padding: 3px 2px;
    background: transparent;
    border: none;
    color: #a1a1a6;
    border-radius: 5px;
    font-size: 10px;
    font-weight: 500;
    cursor: pointer;
    transition: all 0.12s ease;
  }
  .toggle-btn.active {
    background: rgba(255, 255, 255, 0.14);
    color: #ffffff;
    font-weight: 600;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35), inset 0 0.5px 0 rgba(255, 255, 255, 0.2);
  }
  .toggle-btn:hover:not(.active):not(:disabled) {
    background: rgba(255, 255, 255, 0.06);
    color: #f5f5f7;
  }
  .toggle-btn:disabled {
    opacity: 0.25;
    cursor: not-allowed;
  }
  .dim-inputs {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: #8e8e93;
  }
  .num-input {
    width: 50px;
    background: rgba(0, 0, 0, 0.35);
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: #ffffff;
    padding: 4px 6px;
    border-radius: 6px;
    font-size: 11px;
    outline: none;
    transition: all 0.12s ease;
  }
  .num-input:focus {
    border-color: #0a84ff;
    box-shadow: 0 0 0 2px rgba(10, 132, 255, 0.3);
  }
  .num-input:disabled {
    opacity: 0.5;
    cursor: default;
    background: rgba(255, 255, 255, 0.02);
    border-color: rgba(255, 255, 255, 0.06);
    color: #6e6e73;
  }
  .charset-info-badge {
    font-size: 10px;
    color: #8e8e93;
    line-height: 18px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .empty-props {
    justify-content: flex-start;
  }
  .empty-hint {
    font-size: 11px;
    color: #6e6e73;
    font-style: italic;
    padding: 10px 0;
  }
  .charset-select {
    flex: 1;
    background: rgba(0, 0, 0, 0.35);
    border: 1px solid rgba(255, 255, 255, 0.12);
    color: #ffffff;
    padding: 4px 6px;
    border-radius: 6px;
    font-size: 11px;
    outline: none;
    cursor: pointer;
  }
  .charset-select:focus {
    border-color: #0a84ff;
    box-shadow: 0 0 0 2px rgba(10, 132, 255, 0.3);
  }
</style>
