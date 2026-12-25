// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount, unmount, flushSync } from 'svelte';
import App from '../App.svelte';
import Canvas from './Canvas.svelte';
import { Graphic } from '../model/graphic';
import { Project } from '../model/project';
import { defaultPalette } from '../model/palette';
import { createInitialTracingImage } from '../model/tracing';

let store: Record<string, string>;
let storageFull: boolean;
let projectSaves: number;
let app: ReturnType<typeof mount> | undefined;
let target: HTMLDivElement;

function seed(project: Project, settings: object = { isDirty: false }) {
  store['pixel_project'] = project.toJson();
  store['pixel_editor_settings'] = JSON.stringify(settings);
}

function start() {
  app = mount(App, { target });
  flushSync();
}

const statusText = () => {
  flushSync();
  return target.querySelector('.status-bar')!.textContent!;
};
const savedProject = () => JSON.parse(store['pixel_project']);
const undo = () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
  flushSync();
};
const invert = () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'i', ctrlKey: true, bubbles: true }));
  flushSync();
};

async function openFile(name: string, contents: string): Promise<void> {
  // The simulated FileReader runs on real timers, so replace it with an immediate one
  vi.stubGlobal('FileReader', class {
    onload?: (e: { target: { result: string } }) => void;
    readAsText() {
      queueMicrotask(() => this.onload?.({ target: { result: contents } }));
    }
  });
  const input = target.querySelector<HTMLInputElement>('input[accept=".pxp,.json"]')!;
  const file = new File([contents], name);
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  input.value = '';
  const setValue = vi.spyOn(input, 'value', 'set');
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await Promise.resolve();
  flushSync();
  expect(setValue).toHaveBeenCalledWith('');
}

beforeEach(() => {
  vi.useFakeTimers();
  store = {};
  storageFull = false;
  projectSaves = 0;
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      if (k === 'pixel_project') {
        projectSaves++;
        if (storageFull) throw new Error('QuotaExceededError');
      }
      store[k] = v;
    },
    removeItem: (k: string) => { delete store[k]; },
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  target = document.createElement('div');
  document.body.appendChild(target);
});

afterEach(() => {
  if (app) unmount(app);
  app = undefined;
  target.remove();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('Saving to the browser', () => {
  it('saves a burst of changes once', () => {
    seed(new Project('p', [Graphic.newSprite('s', 4, 4)]));
    start();
    vi.advanceTimersByTime(1000);
    projectSaves = 0;

    invert();
    invert();
    invert();
    expect(projectSaves).toBe(0);
    vi.advanceTimersByTime(1000);
    expect(projectSaves).toBe(1);
    expect(savedProject().graphics[0].pixels).toBe('1'.repeat(16));

    vi.advanceTimersByTime(20000);
    expect(projectSaves).toBe(1);
  });

  it('saves pending changes when the page closes', () => {
    seed(new Project('p', [Graphic.newSprite('s', 4, 4)]));
    start();
    invert();
    window.dispatchEvent(new Event('beforeunload'));
    expect(savedProject().graphics[0].pixels).toBe('1'.repeat(16));
  });

  it('says so when saving fails, and recovers by itself', () => {
    seed(new Project('p', [Graphic.newSprite('s', 4, 4)]));
    start();
    vi.advanceTimersByTime(1000);
    expect(statusText()).toContain('Saved in browser');

    storageFull = true;
    invert();
    vi.advanceTimersByTime(1000);
    expect(statusText()).toContain('Not saved in browser');

    storageFull = false;
    vi.advanceTimersByTime(5000);
    expect(statusText()).toContain('✓ Saved in browser');
    expect(savedProject().graphics[0].pixels).toBe('1'.repeat(16));
  });

  it('remembers unexported changes across reloads', () => {
    seed(new Project('p', [Graphic.newSprite('s', 4, 4)]));
    start();
    expect(statusText()).not.toContain('Unexported');
    invert();
    vi.advanceTimersByTime(1000);
    unmount(app!);
    start();
    expect(statusText()).toContain('Unexported');
  });
});

describe('Opening a project', () => {
  const other = () => new Project('other', [Graphic.newSprite('opened', 5, 5)]).toJson();

  it('opens without asking when nothing would be lost, and is not marked unexported', async () => {
    const ask = vi.fn(() => true);
    vi.stubGlobal('confirm', ask);
    seed(new Project('p', [Graphic.newSprite('s', 4, 4)]));
    start();
    await openFile('other.pxp', other());
    vi.advanceTimersByTime(1000);
    expect(ask).not.toHaveBeenCalled();
    expect(savedProject().graphics[0].name).toBe('opened');
    expect(statusText()).not.toContain('Unexported');
  });

  it('asks before replacing unexported changes and keeps them if declined', async () => {
    const ask = vi.fn(() => false);
    vi.stubGlobal('confirm', ask);
    seed(new Project('p', [Graphic.newSprite('s', 4, 4)]));
    start();
    invert();
    await openFile('other.pxp', other());
    vi.advanceTimersByTime(1000);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(savedProject().graphics[0].pixels).toBe('1'.repeat(16));

    ask.mockReturnValue(true);
    await openFile('other.pxp', other());
    vi.advanceTimersByTime(1000);
    expect(savedProject().graphics[0].name).toBe('opened');
  });
});

describe('Tracing image undo', () => {
  it('undoes a whole drag in one step', () => {
    const sprite = Graphic.newSprite('s', 24, 21);
    sprite.tracingImage = createInitialTracingImage(24, 21, 100, 100, 'data:image/png;base64,abc');
    const startX = sprite.tracingImage.x;
    const snapshots: number[] = [];
    const canvas = mount(Canvas, {
      target,
      props: {
        project: new Project('p', [sprite]),
        graphic: sprite,
        palette: defaultPalette(),
        tool: 'pencil',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        isAdjustingTracing: true,
        onSnapshot: () => snapshots.push(sprite.tracingImage!.x),
      },
    });
    flushSync();
    const el = target.querySelector<HTMLCanvasElement>('canvas.pixel-canvas')!;
    const { x, y } = (canvas as any).getPanOffsets();
    expect([x, y]).toEqual([0, 0]);
    const fire = (type: string, cx: number, cy: number) =>
      el.dispatchEvent(new MouseEvent(type, { clientX: cx, clientY: cy, bubbles: true }));

    // Try points until one lands inside the image, away from its corner handles
    let moved = false;
    for (let px = 0; px < 400 && !moved; px += 20) {
      fire('mousedown', px, 60);
      fire('mousemove', px + 30, 60);
      fire('mousemove', px + 60, 60);
      moved = sprite.tracingImage!.x !== startX;
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    }
    expect(moved).toBe(true);
    expect(snapshots).toEqual([startX]);
    unmount(canvas);
  });
});

describe('Bit depth in the app', () => {
  it('keeps the visible colors of a sprite and can be undone', () => {
    const sprite = Graphic.newSprite('s', 4, 1, 4);
    sprite.slots = [6, 14, 1, 11];
    sprite.pixels.set([0, 1, 2, 3]);
    seed(new Project('p', [sprite]));
    start();
    const click4bpp = Array.from(target.querySelectorAll<HTMLButtonElement>('.bpp-btn')).find((b) => b.textContent?.trim() === '4')!;
    click4bpp.click();
    flushSync();
    vi.advanceTimersByTime(1000);
    expect(savedProject().graphics[0].pixels).toBe('6e1b');
    undo();
    vi.advanceTimersByTime(1000);
    expect(savedProject().graphics[0].pixels).toBe('0123');
  });
});

describe('Selected drawing color', () => {
  const setBpp = (bpp: number) => {
    Array.from(target.querySelectorAll<HTMLButtonElement>('.bpp-btn'))
      .find((b) => b.textContent?.trim() === String(bpp))!
      .click();
    flushSync();
  };
  const selection = () => target.querySelector('.swatch-labels')!.textContent!.replace(/\s+/g, ' ').trim();
  const slotted = (name: string) => {
    const sprite = Graphic.newSprite(name, 4, 1, 4);
    sprite.slots = [6, 14, 1, 11];
    return sprite;
  };

  it('stays the same through bit depth changes, undo and redo', () => {
    seed(new Project('p', [slotted('s')]), { isDirty: false, primary: 3, secondary: 0 });
    start();
    expect(selection()).toBe('L: Slot 3 R: Slot 0 (BG)');
    setBpp(4);
    expect(selection()).toBe('L: Color #11 R: Color #6');
    setBpp(2);
    expect(selection()).toBe('L: Slot 3 R: Slot 0 (BG)');
    undo();
    expect(selection()).toBe('L: Color #11 R: Color #6');
    undo();
    expect(selection()).toBe('L: Slot 3 R: Slot 0 (BG)');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true }));
    flushSync();
    expect(selection()).toBe('L: Color #11 R: Color #6');
  });

  it('falls back to a valid slot when the color is not in any slot', () => {
    seed(new Project('p', [Graphic.newSprite('s', 4, 1, 16)]), { isDirty: false, primary: 12, secondary: 0 });
    start();
    expect(selection()).toContain('L: Color #12');
    setBpp(2);
    expect(selection()).toBe('L: Slot 3 R: Slot 0 (BG)');
  });

  it('stays a slot number for charsets used by a screen', () => {
    const charset = Graphic.newCharset('c', 8, 8, 4);
    charset.slots = [6, 14];
    seed(new Project('p', [charset, Graphic.newScreen('scr', 4, 4, 'c')]), { isDirty: false, primary: 1, secondary: 0 });
    start();
    setBpp(4);
    expect(selection()).toContain('L: Color #1 ');
  });
});

describe('Sprite previews', () => {
  it('do not shift when the whole sprite already fits', () => {
    vi.stubGlobal('innerWidth', 1400);
    const sprite = Graphic.newSprite('s', 160, 200, 16);
    const canvas = mount(Canvas, {
      target,
      props: {
        project: new Project('p', [sprite]), graphic: sprite, palette: defaultPalette(),
        tool: 'pan', brushShape: 'square', brushSize: 1, fillMode: false, zoomIndex: 5,
      },
    });
    flushSync();
    const container = target.querySelector<HTMLDivElement>('.canvas-container')!;
    Object.defineProperty(container, 'clientWidth', { value: 1049, configurable: true });
    Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true });
    const viewports = target.querySelectorAll<HTMLElement>('.preview-viewport');
    // Everything fits in the first preview, only the width fits in the second, nothing in the third
    [[400, 400], [400, 100], [100, 100]].forEach(([w, h], i) => {
      Object.defineProperty(viewports[i], 'clientWidth', { value: w, configurable: true });
      Object.defineProperty(viewports[i], 'clientHeight', { value: h, configurable: true });
    });
    for (let i = 0; i < 5; i++) (canvas as any).zoomIn();
    flushSync();
    const main = target.querySelector<HTMLCanvasElement>('canvas.pixel-canvas')!;
    main.dispatchEvent(new MouseEvent('mousedown', { clientX: 400, clientY: 300, bubbles: true }));
    main.dispatchEvent(new MouseEvent('mousemove', { clientX: 800, clientY: 700, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    flushSync();
    const shift = (i: number) => viewports[i].querySelector('canvas')!.style.transform.match(/-?\d+/g)!.map(Number);
    expect(shift(0)).toEqual([0, 0]);
    expect(shift(1)[0]).toBe(0);
    expect(shift(1)[1]).not.toBe(0);
    expect(shift(2)[0]).not.toBe(0);
    unmount(canvas);
  });
});
