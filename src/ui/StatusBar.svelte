<script lang="ts" module>
  export type SaveStatus = 'saved' | 'saving' | 'failed';
</script>

<script lang="ts">
  import type { Graphic } from '../model/graphic';
  import type { Palette } from '../model/palette';
  import { isDirectColorMode } from '../model/render';
  import { APP_VERSION } from '../version';

  let {
    graphic,
    palette,
    projectRevision = 0,
    hoverPt = null,
    zoom = 16,
    isDirty = false,
    saveStatus = 'saved',
    activeCharIndex = 0,
  } = $props<{
    graphic?: Graphic | null;
    palette?: Palette;
    projectRevision?: number;
    hoverPt?: { x: number; y: number } | null;
    zoom?: number;
    isDirty?: boolean;
    saveStatus?: SaveStatus;
    activeCharIndex?: number;
  }>();

  let modeStr = $derived.by(() => {
    if (!graphic) return '';
    projectRevision;
    const bpp = graphic.bpp;
    const aspect = graphic.pixelAspectRatio;
    return `${bpp} bpp · ${aspect}`;
  });

  let dimText = $derived.by(() => {
    if (!graphic) return '—';
    projectRevision;
    if (graphic.isScreen()) {
      const info = graphic.screenInfo();
      return `${info?.columns ?? 40} × ${info?.rows ?? 25} chars · ${graphic.bpp}bpp (Screen)`;
    }
    return `${graphic.width} × ${graphic.height} (${modeStr})`;
  });

  let hoverText = $derived.by(() => {
    if (!graphic || !hoverPt) return '—';
    const { x, y } = hoverPt;
    if (graphic.isScreen()) {
      const charCode = graphic.getScreenChar(x, y);
      const hex = charCode.toString(16).toUpperCase().padStart(2, '0');
      const colors = graphic.getScreenCellColors(x, y);
      return `Col: ${x}, Row: ${y} · Char #${charCode} ($${hex}) · Colors: [${Array.from(colors).join(', ')}]`;
    }
    const isDirect = palette ? isDirectColorMode(graphic, palette) : graphic.bpp === 8;
    if (graphic.isCharset()) {
      const v = graphic.getCharPixel(activeCharIndex, x, y) ?? 0;
      return isDirect
        ? `Char #${activeCharIndex} · Pixel (${x}, ${y}) · color #${v}`
        : `Char #${activeCharIndex} · Pixel (${x}, ${y}) · slot ${v}`;
    }
    const v = graphic.getMerged(x, y) ?? 0;
    return isDirect
      ? `Pixel (${x}, ${y}) · color #${v}`
      : `Pixel (${x}, ${y}) · slot ${v}`;
  });
</script>

<div class="status-bar">
  <div class="left-section">
    <span class="dim-text">{dimText}</span>
    <span class="sep">|</span>
    <span class="zoom-text">zoom {zoom}×</span>
    <span class="sep">|</span>
    <span class="hover-text">{hoverText}</span>
  </div>

  <div class="right-section">
    {#if saveStatus === 'failed'}
      <span
        class="save-failed-badge"
        role="alert"
        title="Browser storage is full or blocked. Save the project to a .pxp file so you don't lose your work."
      >⚠ Not saved in browser</span>
    {:else if saveStatus === 'saved'}
      <span class="saved-badge" title="All edits are stored in your browser">✓ Saved in browser</span>
    {:else}
      <span class="saving-badge">Saving...</span>
    {/if}
    <span class="sep">|</span>
    {#if isDirty}
      <span class="dirty-badge" title="Changes not yet downloaded to a .pxp file">● Unexported</span>
      <span class="sep">|</span>
    {/if}
    <span class="hints">Hold Alt: eyedropper · Hold Shift: snap</span>
    <span class="sep">|</span>
    <span class="version-tag" title="FatPixel v{APP_VERSION}">v{APP_VERSION}</span>
  </div>
</div>

<style>
  .status-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    background: rgba(22, 22, 26, 0.95);
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding: 0 12px;
    height: 25px;
    font-size: 11px;
    color: #8e8e93;
    white-space: nowrap;
    overflow: hidden;
    user-select: none;
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", sans-serif;
  }
  .left-section,
  .right-section {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .dim-text {
    color: #e5e5ea;
    font-weight: 500;
  }
  .zoom-text {
    font-family: ui-monospace, monospace;
    color: #a1a1a6;
  }
  .hover-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: #a1a1a6;
  }
  .sep {
    color: rgba(255, 255, 255, 0.12);
  }
  .saved-badge {
    color: #30d158;
    font-weight: 500;
  }
  .save-failed-badge {
    color: #ff453a;
    font-weight: 600;
  }
  .saving-badge {
    color: #0a84ff;
    font-weight: 500;
  }
  .dirty-badge {
    color: #ff9f0a;
    font-weight: 500;
  }
  .hints {
    color: #6e6e73;
  }
  .version-tag {
    color: #8e8e93;
    font-family: ui-monospace, monospace;
    font-size: 10px;
    padding: 1px 6px;
    background: rgba(255, 255, 255, 0.05);
    border-radius: 999px;
    border: 1px solid rgba(255, 255, 255, 0.08);
  }
  @media (max-width: 900px) {
    .hints {
      display: none;
    }
  }
  @media (max-width: 650px) {
    .version-tag {
      display: none;
    }
  }
</style>
