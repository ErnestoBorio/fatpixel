// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import App from '../App.svelte';
import { Graphic } from '../model/graphic';
import { Project } from '../model/project';
import { getMemoryClipboard, setMemoryClipboard } from '../model/clipboard';
import { loadProjectFromStorage, saveAllToStorage } from '../model/storage';
import { setPlatformOverride } from '../platform';

const memory = new Map<string, string>();
const storage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, v),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: () => null,
  length: 0,
} as Storage;

describe('layers in the app', () => {
  let app: Record<string, any>;
  let target: HTMLElement;
  let originalStorage: PropertyDescriptor | undefined;

  beforeEach(() => {
    setPlatformOverride(true);
    originalStorage = Object.getOwnPropertyDescriptor(window, 'localStorage');
    Object.defineProperty(window, 'localStorage', { value: storage, configurable: true });
    const g = Graphic.newSprite('hero', 4, 1, 4);
    g.set(0, 0, 1);
    saveAllToStorage(new Project('p', [g]), { activeGraphicIndex: 0 } as any);
    target = document.createElement('div');
    document.body.appendChild(target);
    app = mount(App, { target });
    flushSync();
  });

  afterEach(() => {
    unmount(app);
    memory.clear();
    if (originalStorage) Object.defineProperty(window, 'localStorage', originalStorage);
    else delete (window as any).localStorage;
    document.body.innerHTML = '';
    setMemoryClipboard(null);
    setPlatformOverride(null);
  });

  const items = () => [...target.querySelectorAll<HTMLElement>('.layer-item')];
  const names = () => items().map((el) => el.querySelector('.name')?.textContent);
  const click = (el: Element | null | undefined) => {
    expect(el).toBeTruthy();
    (el as HTMLElement).click();
    flushSync();
  };
  const press = (key: string, init: KeyboardEventInit = {}) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init }));
    flushSync();
  };
  /** The sprite as saved, which is written when the page is about to close. */
  const saved = () => {
    window.dispatchEvent(new Event('beforeunload'));
    return loadProjectFromStorage()!.graphics[0];
  };
  const pixels = () => saved().layers.map((l) => [...l.pixels].join(''));
  const drag = (from: number, to: number, clientY: number) => {
    const fire = (el: Element, type: string) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(e, { clientY });
      el.dispatchEvent(e);
      flushSync();
    };
    fire(items()[from], 'dragstart');
    fire(items()[to], 'dragover');
    fire(items()[to], 'drop');
  };

  it('lists Layer 1, adds, selects and reorders layers, and undoes it', () => {
    expect(names()).toEqual(['Layer 1']);
    click(target.querySelector('.add-layer-btn'));
    expect(names()).toEqual(['Layer 2', 'Layer 1']);
    expect(items()[0].classList.contains('active')).toBe(true);

    drag(1, 0, 1);
    expect(names()).toEqual(['Layer 1', 'Layer 2']);
    expect(items()[1].classList.contains('active')).toBe(true);

    click(items()[0].querySelector('.select-layer-btn'));
    expect(items()[0].classList.contains('active')).toBe(true);

    press('z', { metaKey: true });
    expect(names()).toEqual(['Layer 2', 'Layer 1']);
    press('z', { metaKey: true });
    expect(names()).toEqual(['Layer 1']);
  });

  it('moves only the active layer and blocks edits while it is hidden', () => {
    click(target.querySelector('.add-layer-btn'));
    press('d');
    expect(pixels()).toEqual(['0000', '1000']);

    click(items()[1].querySelector('.select-layer-btn'));
    press('d');
    expect(pixels()).toEqual(['0000', '0100']);

    click(items()[1].querySelector('.visibility-btn'));
    expect(target.querySelector('.hidden-layer-notice')?.textContent).toContain('Layer 1');
    press('d');
    expect(pixels()).toEqual(['0000', '0100']);

    click(target.querySelector('.hidden-layer-btn'));
    expect(target.querySelector('.hidden-layer-notice')).toBeNull();
    press('d');
    expect(pixels()).toEqual(['0000', '0010']);
  });

  it('deletes layers but not the last one', () => {
    const del = (i: number) => items()[i].querySelector<HTMLButtonElement>('.delete-layer-btn')!;
    expect(del(0).disabled).toBe(true);
    click(target.querySelector('.add-layer-btn'));
    click(del(1));
    expect(names()).toEqual(['Layer 2']);
    expect(del(0).disabled).toBe(true);
  });

  it('renames a layer on double click, without triggering tool shortcuts', () => {
    items()[0].querySelector('.select-layer-btn')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    flushSync();
    const input = items()[0].querySelector<HTMLInputElement>('.rename-input')!;
    input.value = 'Outline';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    flushSync();
    expect(names()).toEqual(['Outline']);
    expect(saved().layers[0].name).toBe('Outline');
  });

  it('copies all visible layers with Edit > Copy Merged, and pastes on the active layer', () => {
    click(target.querySelector('.add-layer-btn'));
    press('c', { metaKey: true });
    expect([...getMemoryClipboard()!.pixels]).toEqual([0, 0, 0, 0]);

    click([...target.querySelectorAll('.menu-btn')].find((b) => b.textContent?.trim() === 'Edit'));
    click([...target.querySelectorAll('.dropdown-item')].find((b) => b.textContent?.includes('Copy Merged')));
    expect([...getMemoryClipboard()!.pixels]).toEqual([1, 0, 0, 0]);

    press('v', { metaKey: true });
    // Selecting another layer places the paste on the layer it was started on
    click(items()[1].querySelector('.select-layer-btn'));
    expect(pixels()).toEqual(['1000', '1000']);
  });

  it('shows layers only for sprites', () => {
    click([...target.querySelectorAll('.add-btn')].find((b) => b.textContent?.includes('+Charset')));
    expect(items()).toHaveLength(0);
  });
});
