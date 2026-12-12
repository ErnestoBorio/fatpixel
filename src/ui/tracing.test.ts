// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { mount, flushSync } from 'svelte';
import ToolsPanel from './ToolsPanel.svelte';
import MenuBar from './MenuBar.svelte';
import Canvas from './Canvas.svelte';
import { Graphic } from '../model/graphic';
import { defaultPalette } from '../model/palette';
import { createInitialTracingImage } from '../model/tracing';

describe('Tracing UI & Functionality', () => {
  it('renders Tracing section in ToolsPanel for sprites and handles import/adjust/clear', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const onImport = vi.fn();
    const onToggleAdjust = vi.fn();
    const onClear = vi.fn();
    const onOpacityChange = vi.fn();

    // 1. Without tracing image
    mount(ToolsPanel, {
      target,
      props: {
        tool: 'pencil',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        isScreen: false,
        isCharset: false,
        hasTracingImage: false,
        isAdjustingTracing: false,
        tracingOpacity: 0.5,
        onImportTracingImage: onImport,
        onToggleAdjustTracing: onToggleAdjust,
        onClearTracingImage: onClear,
        onTracingOpacityChange: onOpacityChange,
      },
    });
    flushSync();

    const importBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Import Tracing Image')
    );
    expect(importBtn).toBeDefined();
    importBtn?.click();
    expect(onImport).toHaveBeenCalled();

    // 2. Hide tracing section if graphic is screen or charset
    target.innerHTML = '';
    mount(ToolsPanel, {
      target,
      props: {
        tool: 'char',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        isScreen: true,
        isCharset: false,
        hasTracingImage: false,
        isAdjustingTracing: false,
        tracingOpacity: 0.5,
      },
    });
    flushSync();

    const hiddenImportBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Import Tracing Image')
    );
    expect(hiddenImportBtn).toBeUndefined();

    // 3. With tracing image present in sprite
    target.innerHTML = '';
    mount(ToolsPanel, {
      target,
      props: {
        tool: 'pencil',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        isScreen: false,
        isCharset: false,
        hasTracingImage: true,
        isAdjustingTracing: false,
        tracingOpacity: 0.6,
        onToggleAdjustTracing: onToggleAdjust,
        onClearTracingImage: onClear,
      },
    });
    flushSync();

    const placeBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Place / Scale Image')
    );
    const removeBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Remove Image')
    );
    expect(placeBtn).toBeDefined();
    expect(removeBtn).toBeDefined();

    placeBtn?.click();
    expect(onToggleAdjust).toHaveBeenCalled();

    removeBtn?.click();
    expect(onClear).toHaveBeenCalled();
  });

  it('provides Tracing options in MenuBar for sprites', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const onImportTracing = vi.fn();
    const onClearTracing = vi.fn();

    mount(MenuBar, {
      target,
      props: {
        isSprite: true,
        hasTracingImage: true,
        onImportTracingImage: onImportTracing,
        onClearTracingImage: onClearTracing,
      },
    });
    flushSync();

    // Open File menu
    const fileMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find((b) =>
      b.textContent?.trim() === 'File'
    );
    fileMenuBtn?.click();
    flushSync();

    const menuItems = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item'));
    const importItem = menuItems.find((b) => b.textContent?.includes('Tracing Image'));
    const removeItem = menuItems.find((b) => b.textContent?.includes('Remove Tracing Image'));

    expect(importItem).toBeDefined();
    expect(removeItem).toBeDefined();

    importItem?.click();
    expect(onImportTracing).toHaveBeenCalled();
  });

  it('manages tracing image state in App and clones/serializes properly', () => {
    const sprite = Graphic.newSprite('Test Sprite', 24, 21);
    const tracing = createInitialTracingImage(24, 21, 100, 100, 'data:image/png;base64,abc');
    sprite.tracingImage = tracing;

    // Test Graphic.clone()
    const cloned = sprite.clone();
    expect(cloned.tracingImage).toBeDefined();
    expect(cloned.tracingImage?.dataUrl).toBe('data:image/png;base64,abc');
    expect(cloned.tracingImage?.width).toBe(tracing.width);
    expect(cloned.tracingImage?.height).toBe(tracing.height);

    // Test toJson() and fromJson()
    const json = sprite.toJson();
    expect(json.tracing_image).toBeDefined();
    expect(json.tracing_image?.dataUrl).toBe('data:image/png;base64,abc');

    const restored = Graphic.fromJson(json);
    expect(restored.tracingImage).toBeDefined();
    expect(restored.tracingImage?.dataUrl).toBe('data:image/png;base64,abc');
    expect(restored.tracingImage?.width).toBe(tracing.width);
  });

  it('exits adjusting mode (places the image) when Enter is pressed', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const sprite = Graphic.newSprite('Test Sprite', 24, 21);
    sprite.tracingImage = createInitialTracingImage(24, 21, 100, 100, 'data:image/png;base64,abc');

    let adjusting = true;
    mount(Canvas, {
      target,
      props: {
        graphic: sprite,
        palette: defaultPalette(),
        tool: 'pencil',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        get isAdjustingTracing() { return adjusting; },
        set isAdjustingTracing(val) { adjusting = val; },
      },
    });
    flushSync();

    expect(adjusting).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    flushSync();
    expect(adjusting).toBe(false);
  });
});
