<script lang="ts">
  import { tick } from 'svelte';
  import type { Graphic, Layer } from '../model/graphic';
  import type { Project } from '../model/project';
  import GraphicThumbnail from './GraphicThumbnail.svelte';
  import { ListReorder } from './listReorder.svelte';

  let {
    project,
    graphic,
    projectRevision = 0,
    onSelect,
    onAdd,
    onDuplicate,
    onDelete,
    onReorder,
    onToggleVisibility,
    onRename,
  } = $props<{
    project: Project;
    graphic: Graphic;
    projectRevision?: number;
    onSelect?: (idx: number) => void;
    onAdd?: () => void;
    onDuplicate?: (idx: number) => void;
    onDelete?: (idx: number) => void;
    onReorder?: (fromIdx: number, toIdx: number) => void;
    onToggleVisibility?: (idx: number) => void;
    onRename?: (idx: number, name: string) => void;
  }>();

  // Layers are changed in place, so copy them on every revision to refresh the list
  let layers = $derived.by<Layer[]>(() => {
    projectRevision;
    return graphic.layers.map((layer: Layer) => ({ ...layer }));
  });
  let activeIdx = $derived.by<number>(() => {
    projectRevision;
    return graphic.activeLayerIndex;
  });

  const reorder = new ListReorder(
    '.layer-item',
    () => layers.length,
    (from, to) => onReorder?.(from, to)
  );

  let renamingIdx = $state<number | null>(null);
  let renameInput = $state<HTMLInputElement | null>(null);

  async function startRename(idx: number) {
    renamingIdx = idx;
    await tick();
    renameInput?.select();
  }

  function finishRename(save: boolean) {
    const idx = renamingIdx;
    const name = renameInput?.value;
    renamingIdx = null; // First, because removing the input also blurs it
    if (save && idx !== null && name !== undefined) onRename?.(idx, name);
  }
</script>

<div class="layers-section">
  <div class="header">
    <div class="header-title-row">
      <span class="title">Layers</span>
      <span class="count-pill">{layers.length}</span>
    </div>
    <button class="add-layer-btn" onclick={() => onAdd?.()} title="Add an empty layer above the active one">
      +Layer
    </button>
  </div>

  <div
    class="layers-list"
    role="list"
    aria-label="Layers, top to bottom"
    ondragover={reorder.overList}
    ondragleave={reorder.leave}
    ondrop={reorder.drop}
  >
    {#each layers as layer, idx (idx)}
      <div
        class="layer-item"
        class:active={activeIdx === idx}
        class:hidden-layer={!layer.visible}
        class:dragging={reorder.draggedIdx === idx}
        class:drop-before={reorder.isDropBefore(idx)}
        class:drop-after={reorder.isDropAfter(idx)}
        draggable={renamingIdx !== idx}
        ondragstart={(e) => reorder.start(e, idx)}
        ondragover={(e) => reorder.overItem(e, idx)}
        ondrop={reorder.drop}
        ondragend={reorder.end}
        role="listitem"
      >
        <button
          class="layer-btn visibility-btn"
          title={layer.visible ? 'Hide layer' : 'Show layer'}
          aria-label={layer.visible ? `Hide layer ${layer.name}` : `Show layer ${layer.name}`}
          aria-pressed={layer.visible}
          onclick={() => onToggleVisibility?.(idx)}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">
            <path d="M1.5 8C3.2 5 5.4 3.6 8 3.6S12.8 5 14.5 8C12.8 11 10.6 12.4 8 12.4S3.2 11 1.5 8Z" />
            {#if layer.visible}
              <circle cx="8" cy="8" r="2" />
            {:else}
              <path d="M2.5 13.5 13.5 2.5" />
            {/if}
          </svg>
        </button>

        {#if renamingIdx === idx}
          <input
            type="text"
            class="rename-input"
            aria-label="Layer name"
            value={layer.name}
            bind:this={renameInput}
            onblur={() => finishRename(true)}
            onkeydown={(e) => {
              if (e.key === 'Enter') finishRename(true);
              else if (e.key === 'Escape') finishRename(false);
            }}
          />
        {:else}
          <button
            class="select-layer-btn"
            aria-current={activeIdx === idx}
            onclick={() => onSelect?.(idx)}
            ondblclick={() => startRename(idx)}
            title="{layer.name} (double-click to rename)"
          >
            <span class="thumb-container">
              <GraphicThumbnail {graphic} {layer} palette={project.paletteOf(graphic)} revision={projectRevision} {project} />
            </span>
            <span class="name">{layer.name}</span>
          </button>
        {/if}

        <div class="actions">
          <button
            class="layer-btn"
            title="Duplicate layer (Undoable)"
            aria-label="Duplicate layer {layer.name}"
            onclick={() => onDuplicate?.(idx)}
          >
            ⧉
          </button>
          <button
            class="layer-btn delete-layer-btn"
            title={layers.length > 1 ? 'Delete layer (Undoable)' : 'A sprite needs at least one layer'}
            aria-label="Delete layer {layer.name}"
            disabled={layers.length <= 1}
            onclick={() => onDelete?.(idx)}
          >
            ×
          </button>
        </div>
      </div>
    {/each}
  </div>
</div>

<style>
  .layers-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    flex-shrink: 0;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: center;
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
  .add-layer-btn {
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
  .add-layer-btn:hover {
    background: rgba(10, 132, 255, 0.25);
    color: #ffffff;
    border-color: rgba(10, 132, 255, 0.5);
  }
  .layers-list {
    display: flex;
    flex-direction: column;
    padding: 3px 0;
    background: rgba(0, 0, 0, 0.25);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 8px;
  }
  .layer-item {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px 3px 5px;
    margin: 1px 3px;
    border-radius: 6px;
    cursor: grab;
    position: relative;
    user-select: none;
  }
  .layer-item:hover:not(.active) {
    background: rgba(255, 255, 255, 0.06);
  }
  .layer-item.active {
    background: #0a84ff;
    color: #ffffff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  }
  .layer-item.dragging {
    opacity: 0.35;
    cursor: grabbing;
  }
  .layer-item.drop-before::before,
  .layer-item.drop-after::before {
    content: '';
    position: absolute;
    left: 4px;
    right: 4px;
    height: 2px;
    background: #00d2ff;
    border-radius: 1px;
    box-shadow: 0 0 6px rgba(0, 210, 255, 0.8);
    z-index: 20;
    pointer-events: none;
  }
  .layer-item.drop-before::before {
    top: -2px;
  }
  .layer-item.drop-after::before {
    bottom: -2px;
  }
  .select-layer-btn {
    display: flex;
    align-items: center;
    gap: 8px;
    flex: 1;
    min-width: 0;
    padding: 0;
    background: none;
    border: none;
    color: inherit;
    cursor: pointer;
    text-align: left;
  }
  .thumb-container {
    width: 24px;
    height: 24px;
    min-width: 24px;
    background: #0d0d12;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 4px;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
  }
  .layer-item.active .thumb-container {
    border-color: rgba(255, 255, 255, 0.4);
  }
  .name {
    font-weight: 500;
    font-size: 11px;
    color: #e5e5ea;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .layer-item.active .name {
    color: #ffffff;
    font-weight: 600;
  }
  .hidden-layer .select-layer-btn {
    opacity: 0.5;
  }
  .rename-input {
    flex: 1;
    min-width: 0;
    height: 24px;
    box-sizing: border-box;
    padding: 2px 6px;
    background: rgba(0, 0, 0, 0.55);
    border: 1px solid rgba(255, 255, 255, 0.35);
    border-radius: 5px;
    color: #ffffff;
    font-size: 11px;
    outline: none;
  }
  .actions {
    display: flex;
    gap: 2px;
    flex-shrink: 0;
  }
  .layer-btn {
    display: flex;
    align-items: center;
    background: none;
    border: none;
    color: #a1a1a6;
    cursor: pointer;
    font-size: 12px;
    padding: 2px 4px;
    border-radius: 4px;
    transition: all 0.12s ease;
  }
  .layer-item.active .layer-btn {
    color: rgba(255, 255, 255, 0.9);
  }
  .layer-btn:hover:not(:disabled) {
    color: #ffffff;
    background: rgba(255, 255, 255, 0.15);
  }
  .delete-layer-btn:hover:not(:disabled) {
    color: #ff453a;
    background: rgba(255, 69, 58, 0.2);
  }
  .layer-btn:disabled {
    opacity: 0.3;
    cursor: default;
  }
</style>
