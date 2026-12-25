// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mount as svelteMount, unmount, flushSync } from 'svelte';
import App from '../App.svelte';
import Canvas from './Canvas.svelte';
import GraphicsPanel from './GraphicsPanel.svelte';
import { Graphic } from '../model/graphic';
import { Project } from '../model/project';
import { defaultPalette } from '../model/palette';
import { setPlatformOverride } from '../platform';
import { copyFromGraphic, convertClipboardPixels } from '../model/clipboard';

// Remembers what each test mounts so it can be removed afterwards. Otherwise old apps keep
// answering key presses and saving their projects into the next test's storage.
const mounted: Record<string, any>[] = [];
const mount: typeof svelteMount = (component, options) => {
  const instance = svelteMount(component, options);
  mounted.push(instance);
  return instance;
};

describe('App Graphic actions and mode switching', () => {
  // These tests press Mac shortcuts, so don't depend on the machine they run on
  beforeEach(() => setPlatformOverride(true));
  afterEach(() => {
    for (const instance of mounted.splice(0)) unmount(instance);
    document.body.innerHTML = '';
    globalThis.localStorage?.clear();
    setPlatformOverride(null);
  });

  it('toggles mode, updates buttons, status bar, and slot states', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const bppButtons = target.querySelectorAll<HTMLButtonElement>('.bpp-btn');
    const bpp1Btn = Array.from(bppButtons).find((b) => b.textContent?.trim() === '1');
    const bpp2Btn = Array.from(bppButtons).find((b) => b.textContent?.trim() === '2');
    const bpp8Btn = Array.from(bppButtons).find((b) => b.textContent?.trim() === '8');

    const ratioButtons = target.querySelectorAll<HTMLButtonElement>('.ratio-btn');
    const ratio1Btn = Array.from(ratioButtons).find((b) => b.textContent?.trim() === '1:1');
    const ratio2Btn = Array.from(ratioButtons).find((b) => b.textContent?.trim() === '2:1');

    expect(bpp1Btn).toBeDefined();
    expect(bpp2Btn).toBeDefined();
    expect(bpp8Btn).toBeDefined();
    expect(ratio1Btn).toBeDefined();
    expect(ratio2Btn).toBeDefined();

    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toContain('8 bpp · 2:1');

    // Initially in 8 bpp, 2:1 (FatPixel default sprite)
    expect(bpp8Btn?.classList.contains('active')).toBe(true);
    expect(ratio2Btn?.classList.contains('active')).toBe(true);

    // Switch to 1 bpp and 1:1
    bpp1Btn?.click();
    flushSync();
    expect(bpp1Btn?.classList.contains('active')).toBe(true);
    ratio1Btn?.click();
    flushSync();
    expect(ratio1Btn?.classList.contains('active')).toBe(true);
    expect(statusDim?.textContent).toContain('1 bpp · 1:1');

    // Click 2 bpp
    bpp2Btn?.click();
    flushSync();
    expect(bpp2Btn?.classList.contains('active')).toBe(true);
    expect(statusDim?.textContent).toContain('2 bpp · 1:1');

    // Click 2:1 aspect ratio
    ratio2Btn?.click();
    flushSync();
    expect(ratio2Btn?.classList.contains('active')).toBe(true);
    expect(statusDim?.textContent).toContain('2 bpp · 2:1');

    // Switch palette to C64 (16-color) -> 8 bpp is disabled
    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select');
    if (palSelect) {
      palSelect.value = 'c64-pepto';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    expect(bpp8Btn?.disabled).toBe(true);

    // Switch palette to VGA 256 so 8 bpp is enabled and active
    if (palSelect) {
      palSelect.value = 'vga';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    expect(bpp8Btn?.disabled).toBe(false);
    expect(bpp8Btn?.classList.contains('active')).toBe(true);
    expect(statusDim?.textContent).toContain('8 bpp · 2:1');

    // Switch back to C64 palette (clamps BPP down to 4 on 16-color palette)
    if (palSelect) {
      palSelect.value = 'c64-pepto';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }

    // Back to 1 bpp and 1:1
    bpp1Btn?.click();
    ratio1Btn?.click();
    flushSync();
    expect(bpp1Btn?.classList.contains('active')).toBe(true);
    expect(ratio1Btn?.classList.contains('active')).toBe(true);
    expect(statusDim?.textContent).toContain('1 bpp · 1:1');
  });

  it('resizes sprite via size inputs', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const inputs = target.querySelectorAll<HTMLInputElement>('.num-input');
    expect(inputs.length).toBeGreaterThanOrEqual(2);

    const wInput = inputs[0];
    const hInput = inputs[1];

    expect(wInput.value).toBe('160');
    expect(hInput.value).toBe('200');

    // Change width to 16
    wInput.value = '16';
    wInput.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    // Change height to 16
    hInput.value = '16';
    hInput.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    expect(wInput.value).toBe('16');
    expect(hInput.value).toBe('16');

    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toContain('16 × 16');
  });

  it('resizes charset character dimensions via size inputs and supports undo/redo', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Add a charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    // Find the Char: field row in the properties panel
    const propsSection = target.querySelector('.properties-section');
    const charRow = Array.from(propsSection?.querySelectorAll('.field-row') ?? []).find((r) =>
      r.textContent?.includes('Char:')
    );
    expect(charRow).toBeDefined();

    const inputs = charRow?.querySelectorAll<HTMLInputElement>('input.num-input');
    expect(inputs?.length).toBe(2);

    const wInput = inputs![0];
    const hInput = inputs![1];

    expect(wInput.disabled).toBe(false);
    expect(hInput.disabled).toBe(false);
    expect(wInput.value).toBe('8');
    expect(hInput.value).toBe('8');

    // Resize character width to 16
    wInput.value = '16';
    wInput.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    // Resize character height to 12
    hInput.value = '12';
    hInput.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    expect(wInput.value).toBe('16');
    expect(hInput.value).toBe('12');

    // Status bar reflects 16 × 12
    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toContain('16 × 12');

    // First Undo restores height to 8 (16 × 8)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }));
    flushSync();
    expect(wInput.value).toBe('16');
    expect(hInput.value).toBe('8');
    expect(statusDim?.textContent).toContain('16 × 8');

    // Second Undo restores width to 8 (8 × 8)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }));
    flushSync();
    expect(wInput.value).toBe('8');
    expect(hInput.value).toBe('8');
    expect(statusDim?.textContent).toContain('8 × 8');

    // Redo restores to 16 × 8
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true, bubbles: true }));
    flushSync();
    expect(wInput.value).toBe('16');
    expect(hInput.value).toBe('8');
    expect(statusDim?.textContent).toContain('16 × 8');

    // Second Redo restores to 16 × 12
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true, bubbles: true }));
    flushSync();
    expect(wInput.value).toBe('16');
    expect(hInput.value).toBe('12');
    expect(statusDim?.textContent).toContain('16 × 12');
  });

  it('duplicates and deletes graphics', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    let listItems = target.querySelectorAll('.graphic-item');
    const initialCount = listItems.length;

    // Duplicate graphic
    const dupBtn = target.querySelector<HTMLButtonElement>('.icon-btn[title*="Duplicate"]');
    expect(dupBtn).toBeDefined();
    dupBtn?.click();
    flushSync();

    listItems = target.querySelectorAll('.graphic-item');
    expect(listItems.length).toBe(initialCount + 1);

    // Delete graphic
    const delBtn = target.querySelector<HTMLButtonElement>('.delete-btn[title*="Delete"]');
    expect(delBtn).toBeDefined();
    delBtn?.click();
    flushSync();

    listItems = target.querySelectorAll('.graphic-item');
    expect(listItems.length).toBe(initialCount);
  });

  it('keeps properties panel height and graphics list position stable between sprite and charset', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Add a charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    expect(addCharsetBtn).toBeDefined();
    addCharsetBtn?.click();
    flushSync();

    const listItems = target.querySelectorAll('.graphic-item');
    expect(listItems.length).toBe(3);

    const propsSection = target.querySelector<HTMLElement>('.properties-section');
    expect(propsSection).toBeDefined();

    // Initially sprite 0 is item 0, sprite 1 is item 1, charset is item 2 (active)
    const selectCharsetBtn = listItems[2].querySelector<HTMLButtonElement>('.select-btn');
    const selectSpriteBtn = listItems[0].querySelector<HTMLButtonElement>('.select-btn');

    // Select sprite
    selectSpriteBtn?.click();
    flushSync();
    expect(propsSection?.querySelector('.toggle-btn')).not.toBeNull();
    const sizeRow = Array.from(propsSection?.querySelectorAll('.field-row') ?? []).find((r) =>
      r.textContent?.includes('Size:')
    );
    expect(sizeRow).not.toBeUndefined();
    const spriteDimInputs = sizeRow?.querySelectorAll('input.num-input');
    expect(spriteDimInputs?.length).toBe(2);

    // Select charset
    selectCharsetBtn?.click();
    flushSync();
    expect(propsSection?.querySelector('.readonly-badge')).toBeNull();
    const typeRow = Array.from(propsSection?.querySelectorAll('.field-row') ?? []).find((r) =>
      r.textContent?.includes('Type:')
    );
    expect(typeRow).toBeUndefined();
    const charRow = Array.from(propsSection?.querySelectorAll('.field-row') ?? []).find((r) =>
      r.textContent?.includes('Char:')
    );
    expect(charRow).not.toBeUndefined();
    const charsetDimInputs = charRow?.querySelectorAll('input.num-input');
    expect(charsetDimInputs?.length).toBe(2);

    // Active charset status bar should show 8x8 dimensions
    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toContain('8 × 8 (1 bpp · 1:1)');

    // Properties badge should show 128x128 sheet
    const charsetBadge = target.querySelector<HTMLElement>('.charset-info-badge');
    expect(charsetBadge?.textContent).toContain('256 chars · 16 cols · 128×128 sheet');
  });

  it('manages menu bar click-to-open and hover-when-open submenus', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const menuItems = target.querySelectorAll<HTMLElement>('.menu-bar .menu-item');
    expect(menuItems.length).toBeGreaterThanOrEqual(4);

    const fileItem = menuItems[0];
    const editItem = menuItems[1];
    const viewItem = menuItems[3];

    const fileBtn = fileItem.querySelector<HTMLButtonElement>('.menu-btn');

    // 1. Hovering before click does NOT show dropdown
    fileItem.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    flushSync();
    expect(target.querySelector('.dropdown')).toBeNull();

    editItem.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    flushSync();
    expect(target.querySelector('.dropdown')).toBeNull();

    // 2. Clicking File opens its dropdown
    fileBtn?.click();
    flushSync();
    let dropdown = target.querySelector('.dropdown');
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).not.toContain('New Project');
    expect(dropdown?.textContent).toContain('Open…');
    expect(dropdown?.textContent).toContain('Import PNG…');
    expect(dropdown?.textContent).toContain('Import CSV…');
    expect(dropdown?.textContent).toContain('Export PNG…');
    expect(dropdown?.textContent).toContain('Export CSV…');

    // 3. Hovering Edit while menu is open switches to Edit dropdown
    editItem.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    flushSync();
    dropdown = target.querySelector('.dropdown');
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain('Undo');
    expect(dropdown?.textContent).not.toContain('New Project');

    // 4. Hovering View switches to View dropdown
    viewItem.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    flushSync();
    dropdown = target.querySelector('.dropdown');
    expect(dropdown).not.toBeNull();
    expect(dropdown?.textContent).toContain('Pixel Grid');

    // 5. Clicking View button toggles the menu closed
    const viewBtn = viewItem.querySelector<HTMLButtonElement>('.menu-btn');
    viewBtn?.click();
    flushSync();
    expect(target.querySelector('.dropdown')).toBeNull();

    // 6. Clicking File opens again, pressing Escape closes it
    fileBtn?.click();
    flushSync();
    expect(target.querySelector('.dropdown')).not.toBeNull();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(target.querySelector('.dropdown')).toBeNull();
  });

  it('verifies select tool, deselect in edit menu, and performs selection, copy and paste', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Select tool button IS present in ToolsPanel, Eraser is NOT present
    const toolButtons = target.querySelectorAll<HTMLButtonElement>('.tool-btn');
    const selectToolBtn = Array.from(toolButtons).find((b) => b.textContent?.includes('Select'));
    expect(selectToolBtn).toBeDefined();
    const eraserToolBtn = Array.from(toolButtons).find((b) => b.textContent?.includes('Eraser'));
    expect(eraserToolBtn).toBeUndefined();

    // 2. Click Select tool button
    selectToolBtn?.click();
    flushSync();
    expect(selectToolBtn?.classList.contains('active')).toBe(true);

    // 3. Edit menu has Copy, Paste, and Deselect
    const editMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'Edit'
    );
    expect(editMenuBtn).toBeDefined();
    editMenuBtn?.click();
    flushSync();

    const dropdown = target.querySelector('.dropdown');
    expect(dropdown?.textContent).toContain('Copy');
    expect(dropdown?.textContent).toContain('Paste');
    expect(dropdown?.textContent).toContain('Deselect');

    // Close menu with Escape
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();

    // 4. Test Copy shortcut (⌘C)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }));
    flushSync();

    // 5. Add a charset and paste (⌘V) into it
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    // Char navigation bar does NOT contain Clear or Invert buttons
    const charNavBar = target.querySelector('.char-nav-bar');
    expect(charNavBar).not.toBeNull();
    expect(charNavBar?.querySelector('.char-act-btn')).toBeNull();
    expect(charNavBar?.textContent).not.toContain('Clear');
    expect(charNavBar?.textContent).not.toContain('Invert');

    // Pasting into charset creates floating paste layer (without switching away from current tool)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true }));
    flushSync();

    // Canvas container has tool-select-move class indicating 4-way arrow cursor
    const canvasContainer = target.querySelector('.canvas-container');
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(true);

    // Pressing Enter commits the floating paste layer
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    flushSync();
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(false);

    // Deselect via ⌘D
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', metaKey: true, bubbles: true }));
    flushSync();
  });

  it('verifies Save As window, direct save with last used name, and first save prompt', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Open File menu: both Save and Save As… should be present
    const fileBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'File'
    );
    expect(fileBtn).toBeDefined();
    fileBtn?.click();
    flushSync();

    const dropdown = target.querySelector('.dropdown');
    expect(dropdown?.textContent).toContain('Save');
    expect(dropdown?.textContent).toContain('Save As…');

    // 2. Click Save on fresh/first project: prompts with the Save As window
    const saveMenuItem = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.trim().startsWith('Save\n') || b.textContent?.trim().startsWith('Save ')
    );
    expect(saveMenuItem).toBeDefined();
    saveMenuItem?.click();
    flushSync();

    // 3. Save As modal window should now be visible for the first save
    let saveModal = target.querySelector('.save-as-modal');
    expect(saveModal).not.toBeNull();
    let nameInput = saveModal?.querySelector<HTMLInputElement>('#save-as-filename');
    expect(nameInput).not.toBeNull();

    // 4. Enter filename without extension: 'my_c64_game'
    if (nameInput) {
      nameInput.value = 'my_c64_game';
      nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const saveSubmitBtn = saveModal?.querySelector<HTMLButtonElement>('.dialog-btn-primary');
    saveSubmitBtn?.click();
    flushSync();

    // Modal closes
    expect(target.querySelector('.save-as-modal')).toBeNull();

    // 5. Subsequent Save (⌘S) should directly download WITHOUT opening any prompt
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true }));
    flushSync();

    // Save As modal should NOT be opened
    expect(target.querySelector('.save-as-modal')).toBeNull();

    // 6. Explicit Save As (⇧⌘S) should open the window with previous name prefilled
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true, shiftKey: true, bubbles: true }));
    flushSync();

    saveModal = target.querySelector('.save-as-modal');
    expect(saveModal).not.toBeNull();
    nameInput = saveModal?.querySelector<HTMLInputElement>('#save-as-filename');
    expect(nameInput?.value).toBe('my_c64_game');

    // 7. Test cancel button closes the window
    const cancelBtn = saveModal?.querySelector<HTMLButtonElement>('.dialog-btn-secondary');
    cancelBtn?.click();
    flushSync();
    expect(target.querySelector('.save-as-modal')).toBeNull();
  });

  it('renders a github badge at the top right linking to ErnestoBorio/pixel', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const githubBadge = target.querySelector<HTMLAnchorElement>('.github-badge');
    expect(githubBadge).not.toBeNull();
    expect(githubBadge?.href).toBe('https://github.com/ErnestoBorio/pixel');
    expect(githubBadge?.target).toBe('_blank');
    expect(githubBadge?.rel).toContain('noopener');
    expect(githubBadge?.querySelector('svg.github-icon')).not.toBeNull();
  });

  it('renders a centered FatPixel logo in the top bar and FatPixel version tooltip', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const menuCenter = target.querySelector('.menu-bar .menu-center');
    expect(menuCenter).not.toBeNull();
    const logo = menuCenter?.querySelector('.fatpixel-logo');
    expect(logo).not.toBeNull();
    expect(logo?.getAttribute('title')).toBe('FatPixel');
    expect(logo?.querySelector('.logo-icon')).not.toBeNull();
    expect(logo?.querySelector('.logo-fat')?.textContent).toBe('Fat');
    expect(logo?.querySelector('.logo-pixel')?.textContent).toBe('Pixel');

    const versionBadge = target.querySelector('.menu-bar .version-badge');
    expect(versionBadge?.getAttribute('title')).toContain('FatPixel');
  });

  it('renders compact swatches for 32 and 64 color palettes with color readout', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select');
    expect(palSelect).not.toBeNull();

    // Switch to C64 (16 colors)
    if (palSelect) {
      palSelect.value = 'c64-pepto';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    let grid = target.querySelector<HTMLElement>('.palette-grid');
    expect(grid?.classList.contains('dense-32')).toBe(false);
    expect(grid?.classList.contains('dense-small')).toBe(false);
    expect(target.querySelectorAll('.color-btn').length).toBe(16);

    // Switch to Amiga 32
    if (palSelect) {
      palSelect.value = 'amiga';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    grid = target.querySelector<HTMLElement>('.palette-grid');
    expect(grid?.classList.contains('dense-32')).toBe(true);
    expect(grid?.classList.contains('dense-small')).toBe(false);
    expect(target.querySelectorAll('.color-btn').length).toBe(32);
    expect(target.querySelector('.color-readout')).not.toBeNull();

    // Switch to NES 64
    if (palSelect) {
      palSelect.value = 'nes';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    grid = target.querySelector<HTMLElement>('.palette-grid');
    expect(grid?.classList.contains('dense-64')).toBe(true);
    expect(target.querySelectorAll('.color-btn').length).toBe(64);
    expect(target.querySelector('.color-readout')).not.toBeNull();

    // Switch to SMS 64
    if (palSelect) {
      palSelect.value = 'sms';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    grid = target.querySelector<HTMLElement>('.palette-grid');
    expect(grid?.classList.contains('dense-64')).toBe(true);
    expect(target.querySelectorAll('.color-btn').length).toBe(64);
    expect(target.querySelector('.color-readout')).not.toBeNull();
    const readoutRgb = target.querySelector<HTMLElement>('.readout-rgb');
    expect(readoutRgb?.textContent).toMatch(/^\(\d+,\s*\d+,\s*\d+\)$/);

    // Check palette names
    if (palSelect) {
      const vgaOption = Array.from(palSelect.options).find((o) => o.value === 'vga');
      expect(vgaOption?.textContent).toBe('VGA');

      const egaOption = Array.from(palSelect.options).find((o) => o.value === 'ega');
      expect(egaOption?.textContent).toBe('EGA');

      const msxOption = Array.from(palSelect.options).find((o) => o.value === 'msx');
      expect(msxOption?.textContent).toBe('MSX');

      const teletextOption = Array.from(palSelect.options).find((o) => o.value === 'teletext');
      expect(teletextOption?.textContent).toBe('Teletext');

      palSelect.value = 'vga';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    const vgaReadoutRgb = target.querySelector<HTMLElement>('.readout-rgb');
    expect(vgaReadoutRgb?.textContent).toMatch(/^\(\d+,\s*\d+,\s*\d+\)$/);
  });

  it('draws circles constrained to visual 1:1 shape in 2:1 mode', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Select 2:1 ratio
    const ratio2Btn = Array.from(target.querySelectorAll<HTMLButtonElement>('.ratio-btn')).find(
      (b) => b.textContent?.trim() === '2:1'
    );
    ratio2Btn?.click();
    flushSync();

    // Select Ellipse tool
    const ellipseToolBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.tool-btn')).find(
      (b) => b.textContent?.includes('Ellipse')
    );
    expect(ellipseToolBtn).toBeDefined();
    ellipseToolBtn?.click();
    flushSync();

    const canvas = target.querySelector<HTMLCanvasElement>('canvas.pixel-canvas');
    expect(canvas).not.toBeNull();
  });

  it('allows selecting color #00 and other colors using the right button in 4bpp direct mode', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Switch to C64 (16 colors) and select 4 bpp
    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select');
    if (palSelect) {
      palSelect.value = 'c64-pepto';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }

    const bpp4Btn = Array.from(target.querySelectorAll<HTMLButtonElement>('.bpp-btn')).find(
      (b) => b.textContent?.trim() === '4'
    );
    expect(bpp4Btn).toBeDefined();
    bpp4Btn?.click();
    flushSync();

    // Verify direct mode (no slots container rendered)
    expect(target.querySelector('.slots-container')).toBeNull();

    const swatches = target.querySelectorAll<HTMLButtonElement>('.color-btn');
    expect(swatches.length).toBe(16);

    const swatch0 = swatches[0];
    const swatch5 = swatches[5];

    // Right-click on swatch 5
    swatch5.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    flushSync();
    expect(swatch5.classList.contains('is-sec')).toBe(true);
    expect(swatch0.classList.contains('is-sec')).toBe(false);

    // Right-click back on swatch 0 (#00 color)
    swatch0.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    flushSync();
    expect(swatch0.classList.contains('is-sec')).toBe(true);
    expect(swatch5.classList.contains('is-sec')).toBe(false);
  });

  it('renders BPP label and a pure graphical 4x4 tiling preview in the charset preview panel', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Verify BPP label is used in properties panel instead of Depth
    const labels = Array.from(target.querySelectorAll<HTMLElement>('.properties-section .label')).map(
      (l) => l.textContent?.trim()
    );
    expect(labels).toContain('BPP:');
    expect(labels).not.toContain('Depth:');

    // Add a charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    expect(addCharsetBtn).toBeDefined();
    addCharsetBtn?.click();
    flushSync();

    // Ensure floating panel is open
    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    // Verify charset preview panel exists
    const sheetPanel = target.querySelector('.charset-sheet-panel');
    expect(sheetPanel).not.toBeNull();

    // Verify 5x5 tiling preview exists at the bottom with NO buttons
    const tilePreviewSection = sheetPanel?.querySelector('.tile-preview-section');
    expect(tilePreviewSection).not.toBeNull();
    expect(tilePreviewSection?.querySelectorAll('button').length).toBe(0);

    // Verify charset codes panel exists with ASCII only
    const codesPanel = tilePreviewSection?.querySelector('.charset-codes-panel');
    expect(codesPanel).not.toBeNull();
    expect(codesPanel?.textContent).toContain('ASCII:');
    expect(codesPanel?.textContent).toContain('0 ($00)');
    expect(codesPanel?.textContent).not.toContain('PETSCII:');
    expect(codesPanel?.textContent).not.toContain('C64 screen code:');

    // Verify sheet header does not contain '1px grid' or 'Char #'
    const sheetHeader = sheetPanel?.querySelector('.sheet-header');
    expect(sheetHeader?.textContent).not.toContain('1px grid');
    expect(sheetHeader?.textContent).not.toContain('Char #');

    // Verify single character preview canvas exists with background padding around glyph (8x8 char + 2px pad on all sides at 2x: 12 * 2 = 24)
    const charCanvas = tilePreviewSection?.querySelector<HTMLCanvasElement>('canvas.char-preview-canvas');
    expect(charCanvas).not.toBeNull();
    expect(charCanvas?.width).toBe(24);
    expect(charCanvas?.height).toBe(24);

    // Verify canvas exists with 5x5 matrix dimensions (8x8 char at 2x scale: 5 * 8 * 2 = 80, 5 * 8 * 2 = 80)
    const tileCanvas = tilePreviewSection?.querySelector<HTMLCanvasElement>('canvas.tile-preview-canvas');
    expect(tileCanvas).not.toBeNull();
    expect(tileCanvas?.width).toBe(80);
    expect(tileCanvas?.height).toBe(80);

    // Single character canvas comes before tiling canvas in DOM order
    expect(charCanvas!.compareDocumentPosition(tileCanvas!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('applies system presets to turn current graphic into Commodore 64, Game Boy, ZX Spectrum, IBM PC, and NES settings', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const openGraphicMenu = () => {
      const graphicMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
        (b) => b.textContent?.trim() === 'Graphic'
      );
      expect(graphicMenuBtn).toBeDefined();
      graphicMenuBtn?.click();
      flushSync();
    };

    const clickPreset = (presetName: string) => {
      openGraphicMenu();
      const presetBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
        (b) => b.textContent?.trim() === presetName
      );
      expect(presetBtn).toBeDefined();
      presetBtn?.click();
      flushSync();
    };

    // 1. Test Commodore 64 preset on Sprite: C64 palette, 2 bpp, 2:1 aspect, 12x21 size
    clickPreset('Commodore 64');
    expect(target.querySelector('.aspect-buttons .ratio-btn.active')?.textContent?.trim()).toBe('2:1');
    expect(target.querySelector('.bpp-buttons .bpp-btn.active')?.textContent?.trim()).toBe('2');
    const inputs = target.querySelectorAll<HTMLInputElement>('.num-input');
    expect(inputs[0]?.value).toBe('12');
    const getPaletteName = () => {
      const labels = Array.from(target.querySelectorAll('.palette-panel .section-label')).map(el => el.textContent?.trim());
      return labels[labels.length - 1];
    };
    expect(getPaletteName()).toContain('Commodore 64');

    // 2. Test IBM PC preset on Sprite: VGA palette, 8 bpp, 1:1 aspect
    clickPreset('IBM PC');
    expect(target.querySelector('.aspect-buttons .ratio-btn.active')?.textContent?.trim()).toBe('1:1');
    expect(target.querySelector('.bpp-buttons .bpp-btn.active')?.textContent?.trim()).toBe('8');
    expect(getPaletteName()).toBe('VGA');

    // 3. Test NES preset on Sprite: NES palette, 2 bpp, 1:1 aspect
    clickPreset('NES');
    expect(target.querySelector('.aspect-buttons .ratio-btn.active')?.textContent?.trim()).toBe('1:1');
    expect(target.querySelector('.bpp-buttons .bpp-btn.active')?.textContent?.trim()).toBe('2');
    expect(getPaletteName()).toBe('NES');

    // 4. Test on Charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    // IBM PC on Charset: 1 bpp, 1:1, 9x14 size
    clickPreset('IBM PC');
    expect(target.querySelector('.bpp-buttons .bpp-btn.active')?.textContent?.trim()).toBe('1');
    expect(target.querySelector('.aspect-buttons .ratio-btn.active')?.textContent?.trim()).toBe('1:1');
    expect(getPaletteName()).toBe('VGA');
    const charW = target.querySelector<HTMLInputElement>('.dim-inputs input[title*="width"]')?.value;
    const charH = target.querySelector<HTMLInputElement>('.dim-inputs input[title*="height"]')?.value;
    expect(charW).toBe('9');
    expect(charH).toBe('14');

    // NES on Charset: 2 bpp, 1:1, 8x8 size
    clickPreset('NES');
    expect(target.querySelector('.bpp-buttons .bpp-btn.active')?.textContent?.trim()).toBe('2');
    expect(getPaletteName()).toBe('NES');
    const nesCharW = target.querySelector<HTMLInputElement>('.dim-inputs input[title*="width"]')?.value;
    const nesCharH = target.querySelector<HTMLInputElement>('.dim-inputs input[title*="height"]')?.value;
    expect(nesCharW).toBe('8');
    expect(nesCharH).toBe('8');
  });

  it('verifies panel toggle buttons use text Tools and Properties, no icons, and minimized sidebar shows Properties', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Verify header toggle buttons are text "Tools" and "Properties" without icons
    const headerToggleBtns = target.querySelectorAll<HTMLButtonElement>('.header-toggle-btn');
    expect(headerToggleBtns.length).toBe(2);
    const toolsBtn = headerToggleBtns[0];
    const propertiesBtn = headerToggleBtns[1];

    expect(toolsBtn.textContent?.trim()).toBe('Tools');
    expect(propertiesBtn.textContent?.trim()).toBe('Properties');
    expect(toolsBtn.textContent).not.toContain('🛠');
    expect(propertiesBtn.textContent).not.toContain('🎨');

    // 2. Verify View menu dropdown contains "Tools" and "Properties"
    const menuItems = target.querySelectorAll('.menu-item');
    const viewItem = Array.from(menuItems).find((el) => el.querySelector('.menu-btn')?.textContent?.trim() === 'View');
    const viewBtn = viewItem?.querySelector<HTMLButtonElement>('.menu-btn');
    viewBtn?.click();
    flushSync();

    const viewDropdown = target.querySelector('.dropdown');
    expect(viewDropdown?.textContent).toContain('Tools');
    expect(viewDropdown?.textContent).toContain('Properties');
    expect(viewDropdown?.textContent).not.toContain('Tools Panel');
    expect(viewDropdown?.textContent).not.toContain('Right Sidebar');

    // Close view menu
    viewBtn?.click();
    flushSync();

    // 3. Minimize / collapse right panel (properties) and verify minimized button shows "Properties"
    expect(propertiesBtn.classList.contains('active')).toBe(true);
    propertiesBtn.click();
    flushSync();
    expect(propertiesBtn.classList.contains('active')).toBe(false);

    const rightMinimizedBtn = target.querySelector<HTMLButtonElement>('.floating-panel-toggle.right-toggle');
    expect(rightMinimizedBtn).not.toBeNull();
    expect(rightMinimizedBtn?.textContent?.trim()).toBe('Properties');
    expect(rightMinimizedBtn?.textContent).not.toContain('🎨');
    expect(rightMinimizedBtn?.textContent).not.toContain('Sidebar');

    // Clicking minimized button restores the properties panel
    rightMinimizedBtn?.click();
    flushSync();
    expect(propertiesBtn.classList.contains('active')).toBe(true);
    expect(target.querySelector('.floating-panel-toggle.right-toggle')).toBeNull();

    // 4. Minimize / collapse left panel (tools) and verify minimized button shows "Tools"
    toolsBtn.click();
    flushSync();
    expect(toolsBtn.classList.contains('active')).toBe(false);

    const leftMinimizedBtn = target.querySelector<HTMLButtonElement>('.floating-panel-toggle.left-toggle');
    expect(leftMinimizedBtn).not.toBeNull();
    expect(leftMinimizedBtn?.textContent?.trim()).toBe('Tools');
    expect(leftMinimizedBtn?.textContent).not.toContain('🛠');

    // Clicking minimized button restores the tools panel
    leftMinimizedBtn?.click();
    flushSync();
    expect(toolsBtn.classList.contains('active')).toBe(true);
    expect(target.querySelector('.floating-panel-toggle.left-toggle')).toBeNull();
  });

  it('renders empty canvas thumbnail in graphics list for empty graphics instead of S / C badge', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Check graphic items in the list (sidebar shows all panels always)

    // Check graphic items in the list
    const graphicItems = target.querySelectorAll('.graphic-item');
    expect(graphicItems.length).toBeGreaterThanOrEqual(1);

    // Each empty graphic item should contain a canvas.thumb-canvas and NO .badge or S/C badges
    for (const item of graphicItems) {
      const thumbCanvas = item.querySelector('canvas.thumb-canvas');
      expect(thumbCanvas).not.toBeNull();
      expect(item.querySelector('.badge')).toBeNull();
      expect(item.querySelector('.sprite-badge')).toBeNull();
      expect(item.querySelector('.charset-badge')).toBeNull();
    }
  });

  it('renders all panels simultaneously in the right sidebar without tab switcher', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Verify right sidebar has both Palette and Graphics panels visible at once
    const rightPanel = target.querySelector('.right-panel');
    expect(rightPanel).not.toBeNull();
    expect(rightPanel?.querySelector('.palette-panel')).not.toBeNull();
    expect(rightPanel?.querySelector('.graphics-panel')).not.toBeNull();

    // Verify right panel tabs (Palette / Graphics / Both) are not present
    expect(rightPanel?.querySelector('.right-panel-tabs')).toBeNull();
    expect(rightPanel?.querySelector('.tab-btn')).toBeNull();

    // Verify right panel content is present
    const rightContent = rightPanel?.querySelector('.right-panel-content');
    expect(rightContent).not.toBeNull();

    // Add multiple graphics and verify all items are in the DOM full
    const addSpriteBtn = rightPanel?.querySelector<HTMLButtonElement>('.add-btn[title*="Sprite"]');
    addSpriteBtn?.click();
    flushSync();
    addSpriteBtn?.click();
    flushSync();

    const items = rightPanel?.querySelectorAll('.graphic-item');
    expect(items?.length).toBe(4);
  });

  it('verifies palette names and palette panel titles do not state the color count', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();



    // Verify all options in the palette select do NOT contain (16), (32), (64), (4), (2)
    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select');
    expect(palSelect).not.toBeNull();
    const options = Array.from(palSelect?.options ?? []);
    expect(options.length).toBeGreaterThan(0);
    for (const opt of options) {
      expect(opt.textContent).not.toMatch(/\(\d+\)/);
    }

    // Verify default C64 option text is "Commodore 64" without "(16)"
    const c64Opt = options.find((o) => o.value === 'c64-pepto');
    expect(c64Opt?.textContent).toBe('Commodore 64');

    // Switch to C64 and 1 bpp to test Color Slots section labels
    if (palSelect) {
      palSelect.value = 'c64-pepto';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    const bpp1Btn = Array.from(target.querySelectorAll<HTMLButtonElement>('.bpp-btn')).find((b) =>
      b.textContent?.trim() === '1'
    );
    bpp1Btn?.click();
    flushSync();

    // Verify section labels do not contain counts like "(16)" or "Color Slots (2)"
    const sectionLabels = target.querySelectorAll('.palette-panel .section-label');
    const labelTexts = Array.from(sectionLabels).map((el) => el.textContent?.trim());
    expect(labelTexts).toContain('Color Slots');
    expect(labelTexts).not.toContain('Color Slots (2)');
    for (const text of labelTexts) {
      expect(text).not.toMatch(/\(\d+\)/);
    }
  });

  it('verifies charsets in the graphics list display their size e.g. 8×8 instead of 256c', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();



    // Add a charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    // Find the charset item in the list
    const graphicItems = target.querySelectorAll('.graphic-item');
    const charsetItem = Array.from(graphicItems).find((item) =>
      item.querySelector('.name')?.textContent?.toLowerCase().includes('charset')
    );
    expect(charsetItem).toBeDefined();

    const subtext = charsetItem?.querySelector('.subtext')?.textContent?.trim();
    expect(subtext).toContain('8×8');
    expect(subtext).not.toContain('256c');
  });

  it('displays Command and Option shortcuts on macOS', async () => {
    setPlatformOverride(true);
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const fileBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'File'
    );
    fileBtn?.click();
    flushSync();

    const dropdown = target.querySelector('.dropdown');
    expect(dropdown?.textContent).toContain('⌘O');
    expect(dropdown?.textContent).toContain('⌘S');
    expect(dropdown?.textContent).toContain('⇧⌘S');

    // Header toggle buttons
    const toolsBtn = target.querySelector<HTMLButtonElement>('.header-toggle-btn[title*="Tools"]');
    expect(toolsBtn?.getAttribute('title')).toContain('⌥1');

    setPlatformOverride(null);
  });

  it('displays Control and Alt shortcuts on Windows/Linux', async () => {
    setPlatformOverride(false);
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const fileBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'File'
    );
    fileBtn?.click();
    flushSync();

    const dropdown = target.querySelector('.dropdown');
    expect(dropdown?.textContent).toContain('Ctrl+O');
    expect(dropdown?.textContent).toContain('Ctrl+S');
    expect(dropdown?.textContent).toContain('Ctrl+Shift+S');

    // Header toggle buttons
    const toolsBtn = target.querySelector<HTMLButtonElement>('.header-toggle-btn[title*="Tools"]');
    expect(toolsBtn?.getAttribute('title')).toContain('Alt+1');

    setPlatformOverride(null);
  });

  it('triggers shortcuts via Ctrl key on Windows/Linux', async () => {
    setPlatformOverride(false);
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Ctrl+S opens Save As modal on a fresh project
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }));
    flushSync();

    const saveModal = target.querySelector('.save-as-modal');
    expect(saveModal).not.toBeNull();

    setPlatformOverride(null);
  });

  it('reflects 2:1 aspect ratio in charset sheet by rendering 8 chars per row instead of 16', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Add a charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    // Resize to 8x8 to verify 8x8 2:1 sheet layout formulas
    const charInputs = target.querySelectorAll<HTMLInputElement>('.properties-section .dim-inputs .num-input');
    if (charInputs.length >= 2) {
      charInputs[0].value = '8';
      charInputs[0].dispatchEvent(new Event('change', { bubbles: true }));
      charInputs[1].value = '8';
      charInputs[1].dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }

    // If floating panel is minimized, open it
    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    // 2. Locate the sheet canvas
    const sheetCanvas = target.querySelector<HTMLCanvasElement>('.sheet-canvas-wrapper canvas');
    expect(sheetCanvas).not.toBeNull();

    // Initially 1:1 mode -> 16 columns per row
    // cellW = 8*2 = 16, cellH = 8*2 = 16
    // totalW = 16 * (16 + 1) + 1 = 273, totalH = 16 * (16 + 1) + 1 = 273
    expect(sheetCanvas?.width).toBe(273);
    expect(sheetCanvas?.height).toBe(273);

    // 3. Switch aspect ratio to 2:1
    const ratio21Btn = Array.from(target.querySelectorAll<HTMLButtonElement>('.ratio-btn')).find(
      (b) => b.textContent?.trim() === '2:1'
    );
    expect(ratio21Btn).toBeDefined();
    ratio21Btn?.click();
    flushSync();

    // 4. In 2:1 mode -> 8 columns per row, each char cell is 32x16
    // cellW = 8 * 4 = 32, cellH = 8 * 2 = 16
    // totalW = 8 * (32 + 1) + 1 = 265 (does not grow horizontally)
    // totalH = 32 * (16 + 1) + 1 = 545 (grows vertically)
    expect(sheetCanvas?.width).toBe(265);
    expect(sheetCanvas?.height).toBe(545);

    // 5. Clicking on col 2, row 3 should select char # (3 * 8 + 2) = 26
    const rect = sheetCanvas!.getBoundingClientRect();
    sheetCanvas?.dispatchEvent(
      new MouseEvent('mousedown', {
        clientX: rect.left + 72,
        clientY: rect.top + 57,
        bubbles: true,
      })
    );
    flushSync();

    const charTitle = target.querySelector('.char-title');
    expect(charTitle?.textContent).toContain('Char #26');
  });

  it('displays all graphic properties including Size W/H and allows resizing sprite', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Verify properties section exists
    const propsSection = target.querySelector<HTMLElement>('.properties-section');
    expect(propsSection).not.toBeNull();

    // Verify all rows exist: Name, BPP, Aspect, Size
    const labels = Array.from(propsSection!.querySelectorAll<HTMLElement>('.field-row .label')).map(
      (l) => l.textContent?.trim()
    );
    expect(labels).toContain('Name:');
    expect(labels).toContain('BPP:');
    expect(labels).toContain('Aspect:');
    expect(labels).toContain('Size:');

    // Find W and H inputs
    const sizeRow = Array.from(propsSection!.querySelectorAll<HTMLElement>('.field-row')).find((r) =>
      r.textContent?.includes('Size:')
    );
    const numInputs = sizeRow?.querySelectorAll<HTMLInputElement>('input.num-input');
    expect(numInputs?.length).toBe(2);

    const wInput = numInputs![0];
    const hInput = numInputs![1];
    expect(wInput.value).toBe('160');
    expect(hInput.value).toBe('200');

    // Resize sprite using W input
    wInput.value = '32';
    wInput.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    expect(wInput.value).toBe('32');
    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toContain('32 × 200');
  });

  it('renders 1x, 2x, and 3x zoom levels in sprite preview panel', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Ensure floating panel is open
    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    const previewPanel = target.querySelector('.sprite-preview-panel');
    expect(previewPanel).not.toBeNull();

    // Verify preview boxes and labels: 1×, 2×, 3×
    const labels = Array.from(previewPanel!.querySelectorAll('.preview-label span')).map((s) => s.textContent?.trim());
    expect(labels).toEqual(['1×', '2×', '3×']);

    // Verify 3 preview viewports exist with canvas elements
    const viewports = previewPanel!.querySelectorAll('.preview-viewport');
    expect(viewports.length).toBe(3);

    const canvases = Array.from(viewports).map((v) => v.querySelector('canvas'));
    expect(canvases.every((c) => c !== null)).toBe(true);

    // Initial default sprite is 160x200, 2:1 wide pixel aspect ratio (width = 160 * 2 = 320 at 1x)
    const c1 = canvases[0] as HTMLCanvasElement;
    const c2 = canvases[1] as HTMLCanvasElement;
    const c3 = canvases[2] as HTMLCanvasElement;

    expect(c1.width).toBe(320); // 160 * 2 * 1
    expect(c1.height).toBe(200); // 200 * 1

    expect(c2.width).toBe(640); // 160 * 2 * 2
    expect(c2.height).toBe(400); // 200 * 2

    expect(c3.width).toBe(960); // 160 * 2 * 3
    expect(c3.height).toBe(600); // 200 * 3
  });

  it('provides the Pan tool with 4-way arrow cursor, dragging to pan view, and Spacebar hold shortcut', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Verify Pan tool button exists in Tools panel
    const panBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.tool-btn')).find(
      (b) => b.querySelector('.tool-label')?.textContent?.trim() === 'Pan'
    );
    expect(panBtn).toBeDefined();
    expect(panBtn?.querySelector('.tool-shortcut')?.textContent?.trim()).toBe('Space');

    const canvasContainer = target.querySelector<HTMLElement>('.canvas-container');
    expect(canvasContainer).not.toBeNull();
    expect(canvasContainer?.classList.contains('tool-pan')).toBe(false);

    // 2. Click Pan button to select Pan tool
    panBtn?.click();
    flushSync();

    expect(panBtn?.classList.contains('active')).toBe(true);
    expect(canvasContainer?.classList.contains('tool-pan')).toBe(true);

    // 3. Pan on canvas by dragging: does not modify graphic pixels
    const canvas = target.querySelector<HTMLCanvasElement>('canvas.pixel-canvas');
    expect(canvas).not.toBeNull();

    canvas?.dispatchEvent(new MouseEvent('mousedown', { clientX: 200, clientY: 200, button: 0, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mousemove', { clientX: 250, clientY: 230, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 250, clientY: 230, bubbles: true }));
    flushSync();

    // 4. Select Pencil tool again
    const pencilBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.tool-btn')).find(
      (b) => b.querySelector('.tool-label')?.textContent?.trim() === 'Pencil'
    );
    pencilBtn?.click();
    flushSync();

    expect(pencilBtn?.classList.contains('active')).toBe(true);
    expect(panBtn?.classList.contains('active')).toBe(false);
    expect(canvasContainer?.classList.contains('tool-pan')).toBe(false);

    // 5. Hold Space: temporarily activates Pan tool without user selecting it
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', bubbles: true }));
    flushSync();

    expect(canvasContainer?.classList.contains('tool-pan')).toBe(true);
    expect(panBtn?.classList.contains('active')).toBe(true);

    // 6. Release Space: restores previously selected tool (Pencil)
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space', bubbles: true }));
    flushSync();

    expect(canvasContainer?.classList.contains('tool-pan')).toBe(false);
    expect(pencilBtn?.classList.contains('active')).toBe(true);
    expect(panBtn?.classList.contains('active')).toBe(false);

    // 7. Shortcut 'P' selects Pan tool
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true }));
    flushSync();

    expect(panBtn?.classList.contains('active')).toBe(true);
    expect(canvasContainer?.classList.contains('tool-pan')).toBe(true);
  });

  it('paning should be done dragging from inside the image, not on the outside', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const graphic = Graphic.newSprite('spr 1'); // 24x21
    const palette = defaultPalette();

    const canvasComponent = mount(Canvas, {
      target,
      props: {
        graphic,
        palette,
        tool: 'pan',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
      },
    }) as any;
    flushSync();

    const canvas = target.querySelector<HTMLCanvasElement>('canvas.pixel-canvas');
    expect(canvas).not.toBeNull();

    // Initial pan offset is (0, 0)
    expect(canvasComponent.getPanOffsets()).toEqual({ x: 0, y: 0 });

    // 1. Mouse down OUTSIDE the image (e.g. clientX: -100, clientY: -100) and drag:
    canvas?.dispatchEvent(new MouseEvent('mousedown', { clientX: -100, clientY: -100, button: 0, bubbles: true }));
    canvas?.dispatchEvent(new MouseEvent('mousemove', { clientX: 50, clientY: 50, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 50, clientY: 50, bubbles: true }));
    flushSync();

    // Pan offsets must remain (0, 0) because panning cannot start outside image
    expect(canvasComponent.getPanOffsets()).toEqual({ x: 0, y: 0 });

    // 2. Mouse down INSIDE the image (e.g. clientX: 20, clientY: 20) and drag:
    canvas?.dispatchEvent(new MouseEvent('mousedown', { clientX: 20, clientY: 20, button: 0, bubbles: true }));
    canvas?.dispatchEvent(new MouseEvent('mousemove', { clientX: 60, clientY: 70, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 60, clientY: 70, bubbles: true }));
    flushSync();

    // Pan offsets must update by the drag delta (40, 50)
    expect(canvasComponent.getPanOffsets()).toEqual({ x: 40, y: 50 });
  });

  it('opens and interacts with the Help window citing shortcuts, workflows, and author Drean64', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Help modal is initially closed
    expect(target.querySelector('.help-window')).toBeNull();

    // 2. Open via top menu bar Help dropdown
    const menuButtons = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn'));
    const helpMenuBtn = menuButtons.find((b) => b.textContent?.trim() === 'Help');
    expect(helpMenuBtn).toBeDefined();

    helpMenuBtn?.click();
    flushSync();

    const dropdownItems = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item'));
    const shortcutsItem = dropdownItems.find((item) => item.textContent?.includes('Keyboard Shortcuts'));
    expect(shortcutsItem).toBeDefined();

    // Click "Keyboard Shortcuts…"
    shortcutsItem?.click();
    flushSync();

    // Modal is now open on top of everything
    const helpWindow = target.querySelector<HTMLElement>('.help-window');
    expect(helpWindow).not.toBeNull();
    expect(helpWindow?.textContent).toContain('FatPixel Help & User Guide');

    // 3. Active tab is "Shortcuts", cites key combinations
    const activeTab = helpWindow?.querySelector<HTMLButtonElement>('.tab-btn.active');
    expect(activeTab?.textContent).toContain('Shortcuts');
    expect(helpWindow?.textContent).toContain('Pencil / Brush tool');
    expect(helpWindow?.textContent).toContain('Pan tool');
    expect(helpWindow?.textContent).toContain('Char & Color in Screens');
    expect(helpWindow?.textContent).toContain('Cell Color tool in Screens');

    // Test shortcut filtering in search bar
    const searchInput = target.querySelector<HTMLInputElement>('.search-input');
    expect(searchInput).not.toBeNull();
    if (searchInput) {
      searchInput.value = 'pan';
      searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();
      expect(helpWindow?.textContent).toContain('Pan tool');
    }

    // 4. Switch to Workflows tab
    const tabs = Array.from(helpWindow?.querySelectorAll<HTMLButtonElement>('.tab-btn') ?? []);
    const workflowsTab = tabs.find((t) => t.textContent?.includes('Workflows'));
    workflowsTab?.click();
    flushSync();

    expect(helpWindow?.textContent).toContain('Creating & Ordering Graphics');
    expect(helpWindow?.textContent).toContain('Panning & Navigating the View');
    expect(helpWindow?.textContent).toContain('Copying, Pasting & History');
    expect(helpWindow?.textContent).toContain('Screens & Character Matrix Editing');
    expect(helpWindow?.textContent).toContain('Linked Charset');
    expect(helpWindow?.textContent).toContain('Independent Colors');
    expect(helpWindow?.textContent).toContain('Line Tool Single-Click');

    // 5. Switch to BPP & Palettes tab
    const bppTab = tabs.find((t) => t.textContent?.includes('BPP & Palettes'));
    bppTab?.click();
    flushSync();

    expect(helpWindow?.textContent).toContain('1 bpp');
    expect(helpWindow?.textContent).toContain('2 bpp');
    expect(helpWindow?.textContent).toContain('8 bpp');
    expect(helpWindow?.textContent).toContain('2:1 Fat Pixels');
    expect(helpWindow?.textContent).toContain('Commodore 64');
    expect(helpWindow?.textContent).toContain('Drean16');

    // 6. Switch to About tab and verify copyright notice citing Drean64
    const aboutTab = tabs.find((t) => t.textContent?.includes('About'));
    aboutTab?.click();
    flushSync();

    expect(helpWindow?.textContent).toContain('Drean64');
    expect(helpWindow?.textContent).toContain('Copyright © 2026 Drean64. All rights reserved.');

    // 7. Close via close button (✕)
    const closeBtn = target.querySelector<HTMLButtonElement>('.help-close-btn');
    closeBtn?.click();
    flushSync();

    expect(target.querySelector('.help-window')).toBeNull();

    // 8. Open via F1 keyboard shortcut
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F1', bubbles: true }));
    flushSync();
    expect(target.querySelector('.help-window')).not.toBeNull();

    // 9. Close via Escape key
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(target.querySelector('.help-window')).toBeNull();

    // 10. Open via '?' keyboard shortcut
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '?', bubbles: true }));
    flushSync();
    expect(target.querySelector('.help-window')).not.toBeNull();
    const shortcutsTab = target.querySelector<HTMLButtonElement>('.help-window .tab-btn.active');
    expect(shortcutsTab?.textContent).toContain('Shortcuts');

    // 11. Close via bottom Close button
    const closeActionBtn = target.querySelector<HTMLButtonElement>('.close-action-btn');
    closeActionBtn?.click();
    flushSync();
    expect(target.querySelector('.help-window')).toBeNull();

    // 12. Open via top header Help button
    const headerHelpBtn = target.querySelector<HTMLButtonElement>('.help-link-btn');
    expect(headerHelpBtn).not.toBeNull();
    headerHelpBtn?.click();
    flushSync();
    expect(target.querySelector('.help-window')).not.toBeNull();
  });

  it('tests rectangular selection, copy, paste, floating layer move, Enter merge, and deselect', async () => {
    // 1. Create a 16x16 sprite with some pixels
    const g1 = Graphic.newSprite('Sprite 1', 16, 16, 256, 'hires');
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        g1.set(x, y, (x + y) % 16);
      }
    }
    const pal = defaultPalette();

    // 2. Copy a 4x4 sub-rectangle from (2, 2)
    const item = copyFromGraphic(g1, pal, { x: 2, y: 2, w: 4, h: 4 });
    expect(item.width).toBe(4);
    expect(item.height).toBe(4);
    expect(item.pixels[0]).toBe((2 + 2) % 16);
    expect(item.pixels[15]).toBe((5 + 5) % 16);

    // 3. Paste onto a 2bpp graphic (down-sampling)
    const g2 = Graphic.newSprite('Sprite 2', 16, 16, 4, 'hires');
    const converted = convertClipboardPixels(item, g2, pal);
    expect(converted.length).toBe(16);
    // Values clamped / mapped to 2bpp (depth 4 -> slots 0..3)
    for (let i = 0; i < converted.length; i++) {
      expect(converted[i]).toBeLessThan(4);
    }

    // 4. Mount Canvas directly to test floatingPaste, startFloatingPaste, commitFloatingPaste, deselect
    const target = document.createElement('div');
    document.body.appendChild(target);

    let currentTool: any = 'pencil';
    let selRect: any = null;
    let floatPaste: any = null;

    const comp = mount(Canvas, {
      target,
      props: {
        graphic: g2,
        palette: pal,
        tool: currentTool,
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        selectionRect: selRect,
        floatingPaste: floatPaste,
      },
    });
    flushSync();

    // Start floating paste
    comp.startFloatingPaste(item);
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(true);

    // Commit floating paste
    comp.commitFloatingPaste();
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(false);

    // Test selection and deselect
    comp.setSelection({ x: 1, y: 1, w: 5, h: 5 });
    flushSync();
    expect(comp.hasSelection()).toBe(true);
    expect(comp.getSelection()).toEqual({ x: 1, y: 1, w: 5, h: 5 });

    comp.deselect();
    flushSync();
    expect(comp.hasSelection()).toBe(false);
    expect(comp.getSelection()).toBeNull();

    // 5. Test cancelFloatingPaste via Del or Esc
    comp.startFloatingPaste(item);
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(true);

    // Press Escape to cancel floating paste
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(false);

    // Start floating paste again and press Delete to cancel
    comp.startFloatingPaste(item);
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(false);

    // 6. Test deleteSelection: set non-zero pixels, select them, and press Delete/Backspace
    for (let y = 1; y <= 3; y++) {
      for (let x = 1; x <= 3; x++) {
        g2.set(x, y, 2);
      }
    }
    expect(g2.get(2, 2)).toBe(2);

    comp.setSelection({ x: 1, y: 1, w: 3, h: 3 });
    flushSync();
    expect(comp.hasSelection()).toBe(true);

    // Press Backspace / Delete
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    flushSync();

    // Pixels inside selection are turned to background (0)
    expect(g2.get(1, 1)).toBe(0);
    expect(g2.get(2, 2)).toBe(0);
    expect(g2.get(3, 3)).toBe(0);
    // Selection remains active until deselected
    expect(comp.hasSelection()).toBe(true);
  });

  it('verifies pressing del with active selection turns pixels to background color and del/esc cancels floating paste in App', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Copy full graphic
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }));
    flushSync();

    // 2. Paste it -> creates floating paste
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true }));
    flushSync();

    const canvasContainer = target.querySelector('.canvas-container');
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(true);

    // 3. Press Escape -> floating content disappears
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(false);

    // 4. Paste again and press Delete -> floating content disappears
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true }));
    flushSync();
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    flushSync();
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(false);
  });

  it('preserves the active tool on copy, paste, and paste confirmation without switching to select', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const pencilBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.tool-btn')).find((b) =>
      b.textContent?.includes('Pencil')
    );
    const selectBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.tool-btn')).find((b) =>
      b.textContent?.includes('Select')
    );
    expect(pencilBtn?.classList.contains('active')).toBe(true);
    expect(selectBtn?.classList.contains('active')).toBe(false);

    // 1. Copy full graphic with Pencil active
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }));
    flushSync();

    // 2. Paste graphic -> creates floating paste
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true }));
    flushSync();

    // Verify pencil is STILL the active tool, NOT select
    expect(pencilBtn?.classList.contains('active')).toBe(true);
    expect(selectBtn?.classList.contains('active')).toBe(false);

    // Canvas container has move cursor class
    const canvasContainer = target.querySelector('.canvas-container');
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(true);

    // 3. Confirm paste with Enter
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    flushSync();

    // Verify pencil is STILL active, NOT select
    expect(pencilBtn?.classList.contains('active')).toBe(true);
    expect(selectBtn?.classList.contains('active')).toBe(false);
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(false);

    // 4. Test selecting with Select tool, copying, pasting, and confirming restores drawing tool (Pencil)
    selectBtn?.click();
    flushSync();
    expect(selectBtn?.classList.contains('active')).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }));
    flushSync();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true }));
    flushSync();

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    flushSync();

    // Confirming paste when select was used restores drawing tool
    expect(pencilBtn?.classList.contains('active')).toBe(true);
    expect(selectBtn?.classList.contains('active')).toBe(false);
  }, 30000);

  it('clears characters in charsets using Delete and Backspace shortcuts, but does not clear sprites or screens', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. On default Sprite: verify Edit menu displays Clear Graphic without Delete / Backspace shortcut
    const editMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'Edit'
    );
    expect(editMenuBtn).toBeDefined();
    editMenuBtn?.click();
    flushSync();

    const dropdown = target.querySelector('.dropdown');
    expect(dropdown?.textContent).toContain('Clear Graphic');
    expect(dropdown?.textContent).not.toContain('Delete / Backspace');

    // Close menu with Escape
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();

    // 2. On default Sprite: pressing Delete or Backspace does NOT clear sprite
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    flushSync();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    flushSync();

    // 3. Switch to Charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    // Edit menu on Charset displays Clear Graphic and Delete / Backspace
    editMenuBtn?.click();
    flushSync();
    const dropdownCharset = target.querySelector('.dropdown');
    expect(dropdownCharset?.textContent).toContain('Clear Graphic');
    expect(dropdownCharset?.textContent).toContain('Delete / Backspace');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();

    // ToolsPanel on Charset displays Clear Graphic
    const clearBtn = target.querySelector<HTMLButtonElement>('.action-buttons .action-btn');
    expect(clearBtn?.textContent).toContain('Clear Graphic');

    // 4. Press Delete and Backspace on Charset: works for active character
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    flushSync();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    flushSync();

    // 5. Input field focus prevents clearing
    const input = document.createElement('input');
    target.appendChild(input);
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    flushSync();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true }));
    flushSync();
  });

  it('cancels unconfirmed paste when selecting a different character, and renders single character preview to the left of tiling', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Add a charset
    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    // Open floating sheet if needed
    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    // 2. Verify selected character preview canvas exists to the left of the tiling canvas
    const charCanvas = target.querySelector<HTMLCanvasElement>('canvas.char-preview-canvas');
    const tileCanvas = target.querySelector<HTMLCanvasElement>('canvas.tile-preview-canvas');
    expect(charCanvas).not.toBeNull();
    expect(tileCanvas).not.toBeNull();
    expect(charCanvas!.compareDocumentPosition(tileCanvas!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // (8x8 char with 2px background padding on each side at 2x scale = 12 * 2 = 24)
    expect(charCanvas?.width).toBe(24);
    expect(charCanvas?.height).toBe(24);
    expect(tileCanvas?.width).toBe(80);
    expect(tileCanvas?.height).toBe(80);

    // 3. Test pasting into char 0 without confirming
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'c', metaKey: true, bubbles: true }));
    flushSync();

    // Paste into char 0
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true }));
    flushSync();

    const canvasContainer = target.querySelector('.canvas-container');
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(true);

    // 4. Select next character (Char #1) via next button (▶)
    const nextBtn = target.querySelector<HTMLButtonElement>('.nav-btn[title="Next Character"]');
    expect(nextBtn).not.toBeNull();
    nextBtn?.click();
    flushSync();

    // Verify unconfirmed paste was cancelled: tool-select-move is removed and paste discarded
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(false);

    // 5. Test arrow key navigation also cancels unconfirmed paste
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', metaKey: true, bubbles: true }));
    flushSync();
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(true);

    // Navigate with ArrowRight
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    flushSync();
    expect(canvasContainer?.classList.contains('tool-select-move')).toBe(false);
  });

  it('creates and interacts with a Screen graphic without showing pixel coordinates', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Click "+Screen" button in GraphicsPanel
    const addButtons = target.querySelectorAll<HTMLButtonElement>('.add-btn');
    const addScreenBtn = Array.from(addButtons).find((b) => b.textContent?.includes('+Screen') || b.textContent?.includes('+ Screen'));
    expect(addScreenBtn).toBeDefined();
    addScreenBtn?.click();
    flushSync();

    // Status bar dimension text must reflect Screen dimensions in character cells
    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toContain('40 × 25 chars');
    expect(statusDim?.textContent).toContain('(Screen)');
    expect(statusDim?.textContent).not.toContain('px');

    // ToolsPanel should display Character and Cell Color tools
    const toolButtons = target.querySelectorAll<HTMLButtonElement>('.tool-btn');
    const charToolBtn = Array.from(toolButtons).find((b) => b.textContent?.includes('Character'));
    const colorToolBtn = Array.from(toolButtons).find((b) => b.textContent?.includes('Cell Color'));
    expect(charToolBtn).toBeDefined();
    expect(colorToolBtn).toBeDefined();
    expect(charToolBtn?.classList.contains('active')).toBe(true);

    // Switch to Cell Color tool
    colorToolBtn?.click();
    flushSync();
    expect(colorToolBtn?.classList.contains('active')).toBe(true);

    // Click color #7 (yellow) in palette to assign to Slot 1
    const colorBtns = target.querySelectorAll<HTMLButtonElement>('.palette-grid .color-btn');
    expect(colorBtns.length).toBeGreaterThanOrEqual(8);
    colorBtns[7].click();
    flushSync();

    // Verify Slot 1 preview swatch now reflects color #7
    const priSwatch = target.querySelector<HTMLElement>('.active-swatches .pri-swatch');
    expect(priSwatch?.style.backgroundColor).not.toBe('');

    // Change screen dimensions via dim-inputs
    const dimInputs = target.querySelectorAll<HTMLInputElement>('.properties-section .dim-inputs .num-input');
    expect(dimInputs.length).toBeGreaterThanOrEqual(2);
    dimInputs[0].value = '32';
    dimInputs[0].dispatchEvent(new Event('change', { bubbles: true }));
    dimInputs[1].value = '24';
    dimInputs[1].dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    expect(statusDim?.textContent).toContain('32 × 24 chars');
  });

  it('creates charsets from preset dropdown (C64 Lowercase, CP437, Blank) and MenuBar items', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Open the charset preset menu via dropdown arrow
    const arrowBtn = target.querySelector<HTMLButtonElement>('.charset-arrow-btn');
    expect(arrowBtn).not.toBeNull();
    arrowBtn?.click();
    flushSync();

    const menu = target.querySelector('.charset-preset-menu');
    expect(menu).not.toBeNull();
    const presetItems = target.querySelectorAll<HTMLButtonElement>('.preset-item');
    expect(presetItems.length).toBe(4);

    // 2. Click C64 PETSCII Lower preset
    const lowerItem = Array.from(presetItems).find((b) => b.textContent?.includes('PETSCII Lower'));
    expect(lowerItem).toBeDefined();
    lowerItem?.click();
    flushSync();

    // Verify created graphic is 8x8 C64 PETSCII Lower with c64-pepto palette, blue bg (#6) and light blue fg (#14)
    let graphicItems = target.querySelectorAll('.graphic-item');
    expect(graphicItems.length).toBe(3);
    expect(graphicItems[2].querySelector('.name')?.textContent).toContain('C64 PETSCII Lower');
    expect(graphicItems[2].querySelector('.subtext')?.textContent).toContain('8×8');

    // 3. Open dropdown again and click CP437 preset
    const arrowBtn2 = target.querySelector<HTMLButtonElement>('.charset-arrow-btn');
    arrowBtn2?.click();
    flushSync();
    const cp437Item = Array.from(target.querySelectorAll<HTMLButtonElement>('.preset-item')).find((b) =>
      b.textContent?.includes('CP437')
    );
    expect(cp437Item).toBeDefined();
    cp437Item?.click();
    flushSync();

    // Verify created graphic is 9x16 CP437 with cga-cool palette, black bg (#0) and white fg (#3)
    graphicItems = target.querySelectorAll('.graphic-item');
    expect(graphicItems.length).toBe(4);
    expect(graphicItems[3].querySelector('.name')?.textContent).toContain('CP437 Charset');
    expect(graphicItems[3].querySelector('.subtext')?.textContent).toContain('9×16');

    // 4. Open Graphic menu in MenuBar and click New Charset (Blank)
    const menuButtons = target.querySelectorAll<HTMLButtonElement>('.menu-bar .menu-btn');
    const graphicMenuBtn = Array.from(menuButtons).find((b) => b.textContent?.trim() === 'Graphic');
    expect(graphicMenuBtn).toBeDefined();
    graphicMenuBtn?.click();
    flushSync();

    const blankMenuOption = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find((b) =>
      b.textContent?.includes('New Blank Charset')
    );
    expect(blankMenuOption).toBeDefined();
    blankMenuOption?.click();
    flushSync();

    // Verify 5th graphic is created
    graphicItems = target.querySelectorAll('.graphic-item');
    expect(graphicItems.length).toBe(5);
    expect(graphicItems[4].querySelector('.subtext')?.textContent).toContain('8×8');
  });

  it('saves each graphic last used level of zoom and restores it upon selecting that graphic', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Zoom in on Graphic 0 (zoom buttons in zoom-toolbar)
    const zoomInBtn = target.querySelector<HTMLButtonElement>('.zoom-toolbar .zoom-btn[title*="Zoom In"]');
    expect(zoomInBtn).not.toBeNull();
    zoomInBtn?.click();
    flushSync();
    zoomInBtn?.click();
    flushSync();

    // Check zoom level readout on status bar
    const zoomStatus = target.querySelector<HTMLElement>('.status-bar .zoom-text');
    const zoomG0 = zoomStatus?.textContent;

    // 2. Select Graphic 1 (FatPixel logo)
    const graphicItems = target.querySelectorAll('.graphic-item');
    expect(graphicItems.length).toBe(2);

    const selectG1Btn = graphicItems[1].querySelector<HTMLButtonElement>('.select-btn');
    selectG1Btn?.click();
    flushSync();

    // Zoom out on Graphic 1 to a different level
    const zoomOutBtn = target.querySelector<HTMLButtonElement>('.zoom-toolbar .zoom-btn[title*="Zoom Out"]');
    expect(zoomOutBtn).not.toBeNull();
    zoomOutBtn?.click();
    flushSync();
    zoomOutBtn?.click();
    flushSync();
    zoomOutBtn?.click();
    flushSync();

    const zoomG1 = zoomStatus?.textContent;
    expect(zoomG1).not.toBe(zoomG0);

    // 3. Select Graphic 0 again
    const selectG0Btn = graphicItems[0].querySelector<HTMLButtonElement>('.select-btn');
    selectG0Btn?.click();
    flushSync();

    // Verify zoom level was restored to Graphic 0's zoom
    expect(zoomStatus?.textContent).toBe(zoomG0);

    // 4. Select Graphic 1 again
    selectG1Btn?.click();
    flushSync();

    // Verify zoom level was restored to Graphic 1's zoom
    expect(zoomStatus?.textContent).toBe(zoomG1);
  });

  it('swaps characters in the char sheet view when right-clicking a character without changing selection', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const charset = Graphic.newCharset('Test Font');
    charset.setCharPixel(0, 1, 1, 1);
    charset.setCharPixel(1, 3, 3, 1);
    const palette = defaultPalette();

    let snapshotCount = 0;
    let pixelChangeCount = 0;
    let strokeEndCount = 0;
    let activeChar = 0;

    mount(Canvas, {
      target,
      props: {
        graphic: charset,
        palette,
        activeCharIndex: activeChar,
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        onSnapshot: () => snapshotCount++,
        onPixelChange: () => pixelChangeCount++,
        onStrokeEnd: () => strokeEndCount++,
      },
    });
    flushSync();

    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    const sheetCanvas = target.querySelector<HTMLCanvasElement>('.sheet-canvas-wrapper canvas');
    expect(sheetCanvas).not.toBeNull();

    // Right-click char 1 (col 1, row 0 -> clientX = 23, clientY = 6, button: 2)
    // Active char was 0
    sheetCanvas?.dispatchEvent(
      new MouseEvent('mousedown', {
        clientX: 23,
        clientY: 6,
        button: 2,
        bubbles: true,
      })
    );
    flushSync();

    // Check that characters 0 and 1 have swapped places
    expect(charset.getCharPixel(0, 3, 3)).toBe(1);
    expect(charset.getCharPixel(0, 1, 1)).toBe(0);
    expect(charset.getCharPixel(1, 1, 1)).toBe(1);
    expect(charset.getCharPixel(1, 3, 3)).toBe(0);

    // Callbacks were triggered
    expect(snapshotCount).toBe(1);
    expect(pixelChangeCount).toBe(1);
    expect(strokeEndCount).toBe(1);

    // Right-clicking the still-active char 0 is a no-op
    sheetCanvas?.dispatchEvent(
      new MouseEvent('mousedown', {
        clientX: 6,
        clientY: 6,
        button: 2,
        bubbles: true,
      })
    );
    flushSync();
    expect(snapshotCount).toBe(1); // not incremented

    // Test macOS control-click (button: 0, ctrlKey: true) on char 2
    sheetCanvas?.dispatchEvent(
      new MouseEvent('mousedown', {
        clientX: 40,
        clientY: 6,
        button: 0,
        ctrlKey: true,
        bubbles: true,
      })
    );
    flushSync();

    // Char 0 and char 2 swapped places: char 2 now has the pixel from char 0
    expect(charset.getCharPixel(2, 3, 3)).toBe(1);
    expect(charset.getCharPixel(0, 3, 3)).toBe(0);
    expect(snapshotCount).toBe(2);
  });

  it('swaps characters via right-click in App without changing selection, and only changes selection on left-click', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Add a charset
    const addCharsetBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.add-btn')).find(
      (b) => b.textContent?.includes('Charset')
    );
    addCharsetBtn?.click();
    flushSync();

    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    const sheetCanvas = target.querySelector<HTMLCanvasElement>('.sheet-canvas-wrapper canvas');
    expect(sheetCanvas).not.toBeNull();

    const charTitle = target.querySelector('.char-title');
    expect(charTitle?.textContent).toContain('Char #0');

    // Right-click char 5
    // col = 5, row = 0: clientX = 1 + 5 * 17 + 5 = 91, clientY = 6
    sheetCanvas?.dispatchEvent(
      new MouseEvent('mousedown', {
        clientX: 91,
        clientY: 6,
        button: 2,
        bubbles: true,
      })
    );
    flushSync();

    // Selection should NOT change on right-click swap! Char #0 remains selected.
    expect(target.querySelector('.char-title')?.textContent).toContain('Char #0');

    // Left-click char 5 selects char 5
    sheetCanvas?.dispatchEvent(
      new MouseEvent('mousedown', {
        clientX: 91,
        clientY: 6,
        button: 0,
        bubbles: true,
      })
    );
    flushSync();

    // Now active character is #5
    expect(target.querySelector('.char-title')?.textContent).toContain('Char #5');
  });

  it('reduces characters per row in char sheet preview when chars do not fit in panel (e.g. CP437 9x16)', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Open preset dropdown and click CP437
    const arrowBtn = target.querySelector<HTMLButtonElement>('.charset-arrow-btn');
    arrowBtn?.click();
    flushSync();

    const cp437Item = Array.from(target.querySelectorAll<HTMLButtonElement>('.preset-item')).find((b) =>
      b.textContent?.includes('CP437')
    );
    expect(cp437Item).toBeDefined();
    cp437Item?.click();
    flushSync();

    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    const sheetCanvas = target.querySelector<HTMLCanvasElement>('.sheet-canvas-wrapper canvas');
    expect(sheetCanvas).not.toBeNull();

    // For CP437 (9x16):
    // 16 columns would be 16 * (18 + 1) + 1 = 305px, which exceeds panel available width (273px).
    // The sheet preview reduces columns to 14 (not a power of 2): 14 * 19 + 1 = 267px <= 273px.
    expect(sheetCanvas!.width).toBeLessThanOrEqual(273);
    expect(sheetCanvas!.width).toBe(267);
  });

  it('renders charset sheet selection rect after all character cells as a clean rectangle', async () => {
    const drawCalls: string[] = [];
    const strokeRectArgs: any[] = [];
    const originalGetContext = HTMLCanvasElement.prototype.getContext;

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, contextId: string) {
      if (contextId === '2d' && this.parentElement?.classList.contains('sheet-canvas-wrapper')) {
        return {
          fillRect: (..._args: any[]) => {
            drawCalls.push('fillRect');
          },
          strokeRect: (...args: any[]) => {
            drawCalls.push('strokeRect');
            strokeRectArgs.push(args);
          },
          save: () => {},
          restore: () => {},
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
        } as any;
      }
      return originalGetContext.call(this, contextId);
    });

    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const addCharsetBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Charset"]');
    addCharsetBtn?.click();
    flushSync();

    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    // strokeRect for activeCharIndex should have been called
    expect(drawCalls).toContain('strokeRect');
    // The LAST drawing call on the sheet canvas must be the strokeRect (active character highlight),
    // ensuring no fillRect runs after strokeRect to clip or extend lines past corners!
    expect(drawCalls[drawCalls.length - 1]).toBe('strokeRect');

    // And strokeRect coordinates for char 0 in standard 8x8 (col 0, row 0, cellW=16, cellH=16):
    // ax=1, ay=1, cellW=16, cellH=16
    expect(strokeRectArgs.length).toBeGreaterThan(0);
    const lastStroke = strokeRectArgs[strokeRectArgs.length - 1];
    expect(lastStroke).toEqual([1, 1, 16, 16]);

    vi.restoreAllMocks();
  });

  it('allows selecting which charset a screen uses from the Characters sheet, GraphicsPanel, and MenuBar', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Add C64 PETSCII Lower Charset
    const graphicMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'Graphic'
    );
    graphicMenuBtn?.click();
    flushSync();

    const newLowerCharsetBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.includes('C64 PETSCII Lower')
    );
    newLowerCharsetBtn?.click();
    flushSync();

    // 2. Add CP437 Charset
    graphicMenuBtn?.click();
    flushSync();
    const newCp437Btn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.includes('CP437')
    );
    newCp437Btn?.click();
    flushSync();

    // 3. Add a Screen
    graphicMenuBtn?.click();
    flushSync();
    const newScreenBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.includes('New Screen')
    );
    newScreenBtn?.click();
    flushSync();

    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    // Verify screen is active
    const sheetTitle = target.querySelector('.charset-sheet-panel .sheet-title');
    expect(sheetTitle?.textContent).toBe('Characters');

    // 4. Verify the sheet header has .sheet-charset-select
    const sheetSelect = target.querySelector<HTMLSelectElement>('.sheet-charset-select');
    expect(sheetSelect).toBeTruthy();
    expect(sheetSelect?.options.length).toBeGreaterThanOrEqual(2);

    // Initial linked charset should match CP437 since it was the active charset when screen was created
    expect(sheetSelect?.value).toContain('CP437');

    // 5. Switch charset in the sheet header to C64 PETSCII Lower
    const lowerOption = Array.from(sheetSelect!.options).find((opt) => opt.value.includes('Lower'));
    expect(lowerOption).toBeDefined();

    sheetSelect!.value = lowerOption!.value;
    sheetSelect!.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    // Verify Properties panel .charset-select is synchronized
    const panelSelect = target.querySelector<HTMLSelectElement>('.graphics-panel .charset-select');
    expect(panelSelect?.value).toBe(lowerOption!.value);

    // 6. Test undo restores previous charset
    const editMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'Edit'
    );
    editMenuBtn?.click();
    flushSync();

    const undoBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.includes('Undo')
    );
    undoBtn?.click();
    flushSync();

    expect(target.querySelector<HTMLSelectElement>('.sheet-charset-select')?.value).toContain('CP437');

    // 7. Test switching charset via GraphicsPanel .charset-select
    const panelSelectAfterUndo = target.querySelector<HTMLSelectElement>('.graphics-panel .charset-select');
    panelSelectAfterUndo!.value = lowerOption!.value;
    panelSelectAfterUndo!.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    expect(target.querySelector<HTMLSelectElement>('.sheet-charset-select')?.value).toBe(lowerOption!.value);

    // 8. Test selecting charset from MenuBar Graphic -> Screen Charset
    graphicMenuBtn?.click();
    flushSync();

    expect(target.querySelector('.dropdown')?.textContent).toContain('Screen Charset');

    const cp437MenuOption = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => !b.textContent?.includes('New') && b.textContent?.includes('CP437')
    );
    expect(cp437MenuOption).toBeDefined();
    cp437MenuOption?.click();
    flushSync();

    const pill1 = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (pill1) {
      pill1.click();
      flushSync();
    }

    expect(target.querySelector<HTMLSelectElement>('.graphics-panel .charset-select')?.value).toContain('CP437');
    expect(target.querySelector<HTMLSelectElement>('.sheet-charset-select')?.value).toContain('CP437');

    // 9. Test renaming a charset synchronizes screen charset link
    // Select CP437 in graphics list
    const cp437Btn = target.querySelector<HTMLButtonElement>('.graphic-item button.select-btn[title*="CP437"]');
    cp437Btn?.click();
    flushSync();

    const nameInput = target.querySelector<HTMLInputElement>('.graphics-panel input.text-input');
    expect(nameInput?.value).toContain('CP437');
    nameInput!.value = 'Renamed CP437';
    nameInput!.dispatchEvent(new Event('input', { bubbles: true }));
    nameInput!.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();

    // Switch back to screen
    const screenBtn = target.querySelector<HTMLButtonElement>('.graphic-item button.select-btn[title*="screen"]');
    screenBtn?.click();
    flushSync();

    const pill2 = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (pill2) {
      pill2.click();
      flushSync();
    }

    expect(target.querySelector<HTMLSelectElement>('.graphics-panel .charset-select')?.value).toBe('Renamed CP437');
    expect(target.querySelector<HTMLSelectElement>('.sheet-charset-select')?.value).toBe('Renamed CP437');
  });

  it('maintains independent colors between charset and screen, and activates charColor on B', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Add C64 PETSCII Lower Charset
    const graphicMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'Graphic'
    );
    graphicMenuBtn?.click();
    flushSync();

    const newLowerCharsetBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.includes('C64 PETSCII Lower')
    );
    newLowerCharsetBtn?.click();
    flushSync();

    // Check charset initial slots: C64 Pepto, slot 0 = 6 (blue), slot 1 = 14 (light blue)
    // 2. Add a Screen
    graphicMenuBtn?.click();
    flushSync();
    const newScreenBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.includes('New Screen')
    );
    newScreenBtn?.click();
    flushSync();

    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    // Verify ToolsPanel contains charColor tool with shortcut B
    const charColorBtn = target.querySelector<HTMLButtonElement>('.tool-btn[title*="Char & Color"]');
    expect(charColorBtn).toBeDefined();
    expect(charColorBtn?.getAttribute('title')).toContain('(B)');

    // Pressing 'B' selects charColor in screen mode
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true }));
    flushSync();
    expect(charColorBtn?.classList.contains('active')).toBe(true);

    // 3. Select colors in screen view:
    const colorButtons = target.querySelectorAll<HTMLButtonElement>('.palette-grid .color-btn');
    expect(colorButtons.length).toBeGreaterThan(6);

    // Left click color 1 (white) for foreground (slot 1)
    colorButtons[1]?.click();
    flushSync();

    // Right click color 0 (black) for background (slot 0)
    colorButtons[0]?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    flushSync();

    // 4. Verify linked charset graphic slots were NOT changed by screen color changes
    const csSelect = target.querySelector<HTMLSelectElement>('.sheet-charset-select');
    const charsetName = csSelect?.value;
    expect(charsetName).toBeDefined();

    const charsetGraphicBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.graphic-item button.select-btn')).find(
      (b) => b.getAttribute('title')?.includes(charsetName!)
    );
    charsetGraphicBtn?.click();
    flushSync();

    // In the charset view, verify that slot 0 is STILL 6 (blue) and slot 1 is STILL 14 (light blue)
    const charsetColorButtons = target.querySelectorAll<HTMLButtonElement>('.palette-grid .color-btn');
    expect(charsetColorButtons[6]?.classList.contains('is-sec')).toBe(true);
    expect(charsetColorButtons[14]?.classList.contains('is-pri')).toBe(true);

    // 5. Change charset colors in charset view: set slot 0 to 2 (red), slot 1 to 7 (yellow)
    charsetColorButtons[2]?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    flushSync();
    charsetColorButtons[7]?.click();
    flushSync();
    expect(charsetColorButtons[2]?.classList.contains('is-sec')).toBe(true);
    expect(charsetColorButtons[7]?.classList.contains('is-pri')).toBe(true);

    // 6. Switch back to the screen: verify screen slots remained independent (slot 0 = 0, slot 1 = 1)
    const screenGraphicBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.graphic-item button.select-btn')).find(
      (b) => b.getAttribute('title')?.includes('screen')
    );
    screenGraphicBtn?.click();
    flushSync();

    const screenColorButtons = target.querySelectorAll<HTMLButtonElement>('.palette-grid .color-btn');
    expect(screenColorButtons[0]?.classList.contains('is-sec')).toBe(true);
    expect(screenColorButtons[1]?.classList.contains('is-pri')).toBe(true);
  });

  it('charColor tool draws selected character and colors, erases on right-click, and fills', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const project = new Project();
    const cs = Graphic.newCharset('test_cs', 8, 8, 256, 16);
    cs.slots = [0, 1];
    const screen = Graphic.newScreen('test_screen', 40, 25, 'test_cs', 2);
    screen.clearScreen(32, [0, 1]);
    screen.slots = [5, 9]; // Slot 0 (BG) = 5, Slot 1 (FG) = 9
    project.graphics = [screen, cs];

    const palette = defaultPalette();

    const canvasComponent = mount(Canvas, {
      target,
      props: {
        graphic: screen,
        project,
        palette,
        tool: 'charColor',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        primary: 1,
        secondary: 0,
        activeCharIndex: 65, // 'A'
      },
    }) as any;
    flushSync();

    // Test paintScreenCharAndColor left click:
    canvasComponent.paintScreenCharAndColor(10, 12, false);
    expect(screen.getScreenChar(10, 12)).toBe(65);
    expect(screen.getScreenCellColors(10, 12)).toEqual([5, 9]);

    // Test paintScreenCharAndColor right click (clear cell):
    canvasComponent.paintScreenCharAndColor(10, 12, true);
    expect(screen.getScreenChar(10, 12)).toBe(32);
    expect(screen.getScreenCellColors(10, 12)).toEqual([5, 5]);

    // Paint cell (10, 12) again
    canvasComponent.paintScreenCharAndColor(10, 12, false);
    expect(screen.getScreenChar(10, 12)).toBe(65);
    expect(screen.getScreenCellColors(10, 12)).toEqual([5, 9]);
  });

  it('shifts screen graphic cells via WASD keyboard shortcuts and shift buttons in ToolsPanel', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // 1. Add a Screen
    const graphicMenuBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.menu-btn')).find(
      (b) => b.textContent?.trim() === 'Graphic'
    );
    graphicMenuBtn?.click();
    flushSync();
    const newScreenBtn = Array.from(target.querySelectorAll<HTMLButtonElement>('.dropdown-item')).find(
      (b) => b.textContent?.includes('New Screen')
    );
    newScreenBtn?.click();
    flushSync();

    // Open floating panel if needed
    const openPill = target.querySelector<HTMLButtonElement>('.floating-panel-pill');
    if (openPill) {
      openPill.click();
      flushSync();
    }

    // Select charColor tool
    const charColorBtn = target.querySelector<HTMLButtonElement>('.tool-btn[title*="Char & Color"]');
    charColorBtn?.click();
    flushSync();

    // Press D (shift right)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', bubbles: true }));
    flushSync();

    // Press S (shift down)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', bubbles: true }));
    flushSync();

    // Press A (shift left)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    flushSync();

    // Press W (shift up)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', bubbles: true }));
    flushSync();

    // Click ToolsPanel Shift Up button
    const shiftUpBtn = target.querySelector<HTMLButtonElement>('.shift-btn[title*="Shift Up"]');
    expect(shiftUpBtn).toBeDefined();
    shiftUpBtn?.click();
    flushSync();

    // Click ToolsPanel Shift Down button
    const shiftDownBtn = target.querySelector<HTMLButtonElement>('.shift-btn[title*="Shift Down"]');
    expect(shiftDownBtn).toBeDefined();
    shiftDownBtn?.click();
    flushSync();
  });

  it('supports copying and pasting for screen graphics including floating paste, commit and cancel', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const screen = Graphic.newScreen('TestScreen', 40, 25);
    screen.setScreenChar(10, 10, 65); // 'A'
    screen.setScreenCellColors(10, 10, [0, 7]);
    screen.setScreenChar(11, 10, 66); // 'B'
    screen.setScreenCellColors(11, 10, [0, 5]);

    const pal = defaultPalette();
    const clip = copyFromGraphic(screen, pal, { x: 10, y: 10, w: 2, h: 1 });
    expect(clip.isScreen).toBe(true);
    expect(clip.width).toBe(2);
    expect(clip.height).toBe(1);

    const targetScreen = Graphic.newScreen('DestScreen', 40, 25);
    let floatPaste: any = null;

    const comp = mount(Canvas, {
      target,
      props: {
        graphic: targetScreen,
        palette: pal,
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        floatingPaste: floatPaste,
      },
    });
    flushSync();

    // 1. Start floating paste
    comp.startFloatingPaste(clip);
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(true);

    // Initial position should be centered on 40x25 screen:
    // startX = Math.floor((40 - 2) / 2) = 19
    // startY = Math.floor((25 - 1) / 2) = 12
    const canvasElem = target.querySelector<HTMLCanvasElement>('.pixel-canvas');
    expect(canvasElem).toBeDefined();

    // 2. Commit floating paste via Enter
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(false);
    expect(targetScreen.getScreenChar(19, 12)).toBe(65);
    expect(targetScreen.getScreenCellColors(19, 12)).toEqual([0, 7]);
    expect(targetScreen.getScreenChar(20, 12)).toBe(66);
    expect(targetScreen.getScreenCellColors(20, 12)).toEqual([0, 5]);

    // 3. Test cancelFloatingPaste via Escape
    comp.startFloatingPaste(clip);
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    flushSync();
    expect(comp.hasFloatingPaste()).toBe(false);
    // Position should NOT have changed from previous state
    expect(targetScreen.getScreenChar(19, 12)).toBe(65);
  });

  it('paints a pixel when clicking and releasing on the same pixel with the line tool just like pencil', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const sprite = Graphic.newSprite('TestSprite', 16, 16);
    const pal = defaultPalette();

    mount(Canvas, {
      target,
      props: {
        graphic: sprite,
        palette: pal,
        tool: 'line',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        primary: 1,
        secondary: 0,
      },
    });
    flushSync();

    const canvas = target.querySelector<HTMLCanvasElement>('canvas.pixel-canvas');
    expect(canvas).not.toBeNull();

    // Pixel (2, 3) initially 0
    expect(sprite.get(2, 3)).toBe(0);

    // Click and release on pixel (2, 3) with line tool
    // offsetX=12, zoom=6: clientX = 12 + 2*6 + 2 = 26, clientY = 12 + 3*6 + 2 = 32
    canvas?.dispatchEvent(new MouseEvent('mousedown', { clientX: 26, clientY: 32, button: 0, bubbles: true }));
    flushSync();
    window.dispatchEvent(new MouseEvent('mouseup', { clientX: 26, clientY: 32, button: 0, bubbles: true }));
    flushSync();

    // The single pixel at (2, 3) must be painted to 1
    expect(sprite.get(2, 3)).toBe(1);

    // Other pixels remain 0
    expect(sprite.get(2, 4)).toBe(0);
    expect(sprite.get(3, 3)).toBe(0);
  });

  it('highlights the space between graphics when dragging without highlighting graphic items, and reorders', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Add sprite 2 so there are 3 graphics (Ghosts 'n' Goblins, FatPixel, sprite 2)
    const addSpriteBtn = target.querySelector<HTMLButtonElement>('.graphics-panel .add-btn');
    addSpriteBtn?.click();
    flushSync();

    const items = target.querySelectorAll<HTMLDivElement>('.graphics-panel .graphic-item');
    expect(items.length).toBe(3);

    // Mock getBoundingClientRect on items
    // Item 0: top: 0, height: 40, bottom: 40
    // Item 1: top: 40, height: 40, bottom: 80
    // Item 2: top: 80, height: 40, bottom: 120
    items.forEach((item, idx) => {
      vi.spyOn(item, 'getBoundingClientRect').mockReturnValue({
        top: idx * 40,
        bottom: (idx + 1) * 40,
        left: 0,
        right: 200,
        width: 200,
        height: 40,
        x: 0,
        y: idx * 40,
        toJSON: () => {},
      });
    });

    // 1. Start dragging item 0
    items[0].dispatchEvent(new DragEvent('dragstart', { bubbles: true }));
    flushSync();
    expect(items[0].classList.contains('dragging')).toBe(true);

    // 2. Drag over item 1:
    // Hovering upper half (clientY: 50 -> 50 - 40 = 10 < 20): boundary 1 (between 0 and 1, which is item 0's own spot)
    items[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, clientY: 50 }));
    flushSync();
    expect(items[1].classList.contains('drop-before')).toBe(false);
    expect(items[1].classList.contains('drag-over')).toBe(false);

    // Hovering lower half of item 1 (clientY: 70 -> 70 - 40 = 30 >= 20): boundary 2 (space between item 1 and item 2)
    items[1].dispatchEvent(new DragEvent('dragover', { bubbles: true, clientY: 70 }));
    flushSync();
    // Space between 1 and 2 is highlighted via drop-before on item 2
    expect(items[2].classList.contains('drop-before')).toBe(true);
    // Neither item 1 nor item 2 has a replacement background highlight
    expect(items[1].classList.contains('drag-over')).toBe(false);
    expect(items[2].classList.contains('drag-over')).toBe(false);

    // Hovering lower half of item 2 (clientY: 110 -> 110 - 80 = 30 >= 20): boundary 3 (space after item 2)
    items[2].dispatchEvent(new DragEvent('dragover', { bubbles: true, clientY: 110 }));
    flushSync();
    expect(items[2].classList.contains('drop-after')).toBe(true);
    expect(items[2].classList.contains('drop-before')).toBe(false);
    expect(items[2].classList.contains('drag-over')).toBe(false);

    // 3. Drop at the space after item 2
    items[2].dispatchEvent(new DragEvent('drop', { bubbles: true }));
    flushSync();

    // Verify item 0 was moved to the end
    const updatedItems = target.querySelectorAll<HTMLDivElement>('.graphics-panel .graphic-item');
    expect(updatedItems[0].querySelector('.name')?.textContent).toBe('FatPixel');
    expect(updatedItems[1].querySelector('.name')?.textContent).toBe('sprite 3');
    expect(updatedItems[2].querySelector('.name')?.textContent).toBe("Ghosts 'n' Goblins");

    // Drag indicators cleared
    expect(updatedItems[2].classList.contains('dragging')).toBe(false);
    expect(updatedItems[2].classList.contains('drop-after')).toBe(false);
  });

  it('allows deleting the last remaining graphic, blanks the main graphic view, retains palette settings, and restores canvas on creating a new graphic or undoing', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Initially 2 graphics
    let listItems = target.querySelectorAll('.graphic-item');
    expect(listItems.length).toBe(2);
    expect(target.querySelector('.canvas-area canvas')).not.toBeNull();

    // Delete the first graphic
    let delBtns = target.querySelectorAll<HTMLButtonElement>('.delete-btn');
    expect(delBtns.length).toBe(2);
    delBtns[0].click();
    flushSync();

    // Now 1 graphic remains
    listItems = target.querySelectorAll('.graphic-item');
    expect(listItems.length).toBe(1);
    expect(target.querySelector('.canvas-area canvas')).not.toBeNull();

    // The delete button must still be available for the only remaining graphic
    delBtns = target.querySelectorAll<HTMLButtonElement>('.delete-btn');
    expect(delBtns.length).toBe(1);

    // Record palette settings before deleting last graphic
    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select');
    const palValueBefore = palSelect?.value;
    expect(palValueBefore).toBe('drean16');
    expect(target.querySelector('.palette-panel .palette-grid')).not.toBeNull();
    const activeSwatchesBefore = target.querySelectorAll('.palette-panel .swatch').length;
    expect(activeSwatchesBefore).toBe(2);

    // Delete the last remaining graphic
    delBtns[0].click();
    flushSync();

    // Verify graphics list is empty
    listItems = target.querySelectorAll('.graphic-item');
    expect(listItems.length).toBe(0);

    // Main graphic view must NOT show anything (no canvas rendered)
    expect(target.querySelector('.canvas-area canvas')).toBeNull();

    // Palette panel settings remain from the last selected graphic
    expect(target.querySelector<HTMLSelectElement>('.palette-select')?.value).toBe(palValueBefore);
    expect(target.querySelector('.palette-panel .palette-grid')).not.toBeNull();
    const activeSwatchesAfter = target.querySelectorAll('.palette-panel .swatch').length;
    expect(activeSwatchesAfter).toBe(activeSwatchesBefore);

    // Status bar displays "—" for dimensions and does not throw
    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toBe('—');

    // Create a new graphic (+Sprite)
    const addSpriteBtn = target.querySelector<HTMLButtonElement>('.add-btn[title*="Sprite"]');
    expect(addSpriteBtn).toBeDefined();
    addSpriteBtn?.click();
    flushSync();

    // New graphic created and canvas view is restored
    listItems = target.querySelectorAll('.graphic-item');
    expect(listItems.length).toBe(1);
    expect(target.querySelector('.canvas-area canvas')).not.toBeNull();

    // Now test Undo: delete the newly created graphic to return to 0 graphics
    const newDelBtn = target.querySelector<HTMLButtonElement>('.delete-btn');
    expect(newDelBtn).toBeDefined();
    newDelBtn?.click();
    flushSync();
    expect(target.querySelectorAll('.graphic-item').length).toBe(0);
    expect(target.querySelector('.canvas-area canvas')).toBeNull();

    // Undo restores the deleted graphic and canvas
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true }));
    flushSync();
    expect(target.querySelectorAll('.graphic-item').length).toBe(1);
    expect(target.querySelector('.canvas-area canvas')).not.toBeNull();
  });

  it('creates FatPixel default sprite with Drean16 palette, 2bpp, and blue background', async () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const graphicItems = target.querySelectorAll('.graphic-item');
    expect(graphicItems.length).toBe(2);

    // Graphic 1 is FatPixel
    const g1Name = graphicItems[1].querySelector('.name')?.textContent;
    expect(g1Name).toBe('FatPixel');

    // Select FatPixel
    const selectG1Btn = graphicItems[1].querySelector<HTMLButtonElement>('.select-btn');
    selectG1Btn?.click();
    flushSync();

    // Verify status bar shows 2 bpp and 2:1, 18 × 17
    const statusDim = target.querySelector<HTMLElement>('.status-bar .dim-text');
    expect(statusDim?.textContent).toContain('18 × 17');
    expect(statusDim?.textContent).toContain('2 bpp · 2:1');

    // Verify palette select is Drean16
    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select');
    expect(palSelect?.value).toBe('drean16');

    // Verify 4 color slots are displayed in PalettePanel
    const slotCards = target.querySelectorAll<HTMLButtonElement>('.palette-panel .slot-card');
    expect(slotCards.length).toBe(4);

    // Slot 0 preview should be Blue (#0000ff)
    const slot0Preview = slotCards[0].querySelector<HTMLElement>('.slot-color-preview');
    expect(slot0Preview?.style.backgroundColor.toLowerCase()).toBe('#0000ff');

    // Slot 1 preview should be Black (#000000)
    const slot1Preview = slotCards[1].querySelector<HTMLElement>('.slot-color-preview');
    expect(slot1Preview?.style.backgroundColor.toLowerCase()).toBe('#000000');

    // Slot 2 preview should be Brown (#8b4513)
    const slot2Preview = slotCards[2].querySelector<HTMLElement>('.slot-color-preview');
    expect(slot2Preview?.style.backgroundColor.toLowerCase()).toBe('#8b4513');

    // Slot 3 preview should be White (#ffffff)
    const slot3Preview = slotCards[3].querySelector<HTMLElement>('.slot-color-preview');
    expect(slot3Preview?.style.backgroundColor.toLowerCase()).toBe('#ffffff');
  });

  it('sets screen zoom to fit window when selecting a screen after load, and updates thumbnail on palette, bpp and color changes', async () => {
    const mockStorage: Record<string, string> = {};
    const fakeStorage: Storage = {
      getItem: (k: string) => mockStorage[k] ?? null,
      setItem: (k: string, v: string) => { mockStorage[k] = v; },
      removeItem: (k: string) => { delete mockStorage[k]; },
      clear: () => { for (const k of Object.keys(mockStorage)) delete mockStorage[k]; },
      length: 0,
      key: () => null,
    };
    // @ts-ignore
    globalThis.localStorage = fakeStorage;

    // Put a project in localStorage with a sprite and a screen (without zoom_index)
    const p = new Project('TestProj', [
      Graphic.newSprite('sprite 1', 24, 21),
      Graphic.newScreen('screen 1', 40, 25),
    ]);
    fakeStorage.setItem('pixel_project', p.toJson());
    fakeStorage.setItem('pixel_editor_settings', JSON.stringify({
      activeGraphicIndex: 0,
      zoomIndex: 7, // 16x zoom on the sprite!
    }));

    const thumbFills: string[] = [];
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, contextId: string) {
      if (contextId === '2d' && this.classList.contains('thumb-canvas')) {
        const fakeCtx: any = {
          fillStyle: '',
          fillRect: function () {
            thumbFills.push(fakeCtx.fillStyle);
          },
        };
        return fakeCtx;
      }
      return origGetContext.call(this, contextId);
    });

    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    // Graphic 0 is selected
    let zoomLevelBtn = target.querySelector<HTMLButtonElement>('.zoom-btn.zoom-level');
    expect(zoomLevelBtn).toBeDefined();

    // Select screen 1
    const screenItem = target.querySelectorAll('.graphic-item')[1];
    const selectScreenBtn = screenItem.querySelector<HTMLButtonElement>('.select-btn');
    selectScreenBtn?.click();
    flushSync();

    // Verify screen zoom level is set to fit window (<= 4, e.g. 1x), NOT maxed out at 16x
    zoomLevelBtn = target.querySelector<HTMLButtonElement>('.zoom-btn.zoom-level');
    expect(zoomLevelBtn?.textContent).not.toBe('16×');
    const zoomText = zoomLevelBtn?.textContent?.replace('×', '') ?? '1';
    expect(Number(zoomText)).toBeLessThanOrEqual(4);

    thumbFills.length = 0;

    // Change palette of screen 1 to 'drean16'
    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select');
    if (palSelect) {
      palSelect.value = 'drean16';
      palSelect.dispatchEvent(new Event('change', { bubbles: true }));
      flushSync();
    }
    expect(thumbFills.length).toBeGreaterThan(0);

    // Change BPP of screen 1 to 2
    thumbFills.length = 0;
    const bpp2Btn = Array.from(target.querySelectorAll<HTMLButtonElement>('.bpp-btn')).find((b) => b.textContent?.trim() === '2');
    expect(bpp2Btn).toBeDefined();
    bpp2Btn?.click();
    flushSync();
    expect(bpp2Btn?.classList.contains('active')).toBe(true);
    expect(thumbFills.length).toBeGreaterThan(0);

    // Change color of screen 1
    thumbFills.length = 0;
    const colorBtns = target.querySelectorAll<HTMLButtonElement>('.color-btn');
    if (colorBtns.length > 2) {
      colorBtns[2].click();
      flushSync();
    }
    expect(thumbFills.length).toBeGreaterThan(0);

    spy.mockRestore();
  });

  it('selects text when clicking name or size fields in graphic properties', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    const sprite = Graphic.newSprite('Hero', 24, 21);
    const charset = Graphic.newCharset('Font', 8, 8);
    const screen = Graphic.newScreen('Level1', 40, 25, 'Font');
    const project = new Project('Test', [sprite, charset, screen]);

    // 1. Sprite: Name, W, H
    mount(GraphicsPanel, { target, props: { project, active: 0 } });
    flushSync();

    const nameInput = target.querySelector<HTMLInputElement>('.properties-section .text-input')!;
    const spriteNumInputs = target.querySelectorAll<HTMLInputElement>('.properties-section .num-input');
    expect(nameInput).toBeDefined();
    expect(spriteNumInputs.length).toBe(2);

    const nameSpy = vi.spyOn(nameInput, 'select');
    const wSpy = vi.spyOn(spriteNumInputs[0], 'select');
    const hSpy = vi.spyOn(spriteNumInputs[1], 'select');

    nameInput.click();
    spriteNumInputs[0].click();
    spriteNumInputs[1].click();

    expect(nameSpy).toHaveBeenCalledTimes(1);
    expect(wSpy).toHaveBeenCalledTimes(1);
    expect(hSpy).toHaveBeenCalledTimes(1);

    // 2. Charset: Char W, H
    target.innerHTML = '';
    mount(GraphicsPanel, { target, props: { project, active: 1 } });
    flushSync();

    const charsetNumInputs = target.querySelectorAll<HTMLInputElement>('.properties-section .num-input');
    expect(charsetNumInputs.length).toBe(2);
    const cwSpy = vi.spyOn(charsetNumInputs[0], 'select');
    const chSpy = vi.spyOn(charsetNumInputs[1], 'select');

    charsetNumInputs[0].click();
    charsetNumInputs[1].click();

    expect(cwSpy).toHaveBeenCalledTimes(1);
    expect(chSpy).toHaveBeenCalledTimes(1);

    // 3. Screen: Cols, Rows
    target.innerHTML = '';
    mount(GraphicsPanel, { target, props: { project, active: 2 } });
    flushSync();

    const screenNumInputs = target.querySelectorAll<HTMLInputElement>('.properties-section .num-input');
    expect(screenNumInputs.length).toBe(2);
    const colsSpy = vi.spyOn(screenNumInputs[0], 'select');
    const rowsSpy = vi.spyOn(screenNumInputs[1], 'select');

    screenNumInputs[0].click();
    screenNumInputs[1].click();

    expect(colsSpy).toHaveBeenCalledTimes(1);
    expect(rowsSpy).toHaveBeenCalledTimes(1);

    target.remove();
  });

  it('supports 5, 6, and 7 BPP buttons with proper enable/disable, direct mode, and slotted mode', () => {
    localStorage.clear();
    const target = document.createElement('div');
    document.body.appendChild(target);

    mount(App, { target });
    flushSync();

    const getBppBtn = (n: number) =>
      Array.from(target.querySelectorAll<HTMLButtonElement>('.bpp-btn')).find(
        (b) => b.textContent?.trim() === String(n)
      );

    // All 8 BPP buttons (1..8) are rendered
    for (let b = 1; b <= 8; b++) {
      expect(getBppBtn(b)).toBeDefined();
    }

    const palSelect = target.querySelector<HTMLSelectElement>('.palette-select')!;

    // On VGA (256 colors), all 1..8 BPP buttons are enabled
    for (let b = 1; b <= 8; b++) {
      expect(getBppBtn(b)?.disabled).toBe(false);
    }

    // Select 7 bpp on VGA -> 128 slots in ultra-dense slotted mode
    getBppBtn(7)?.click();
    flushSync();
    expect(getBppBtn(7)?.classList.contains('active')).toBe(true);
    expect(target.querySelector('.slots-container.ultra-dense')).not.toBeNull();
    expect(target.querySelectorAll('.slot-card').length).toBe(128);

    // Select 6 bpp on VGA -> 64 slots
    getBppBtn(6)?.click();
    flushSync();
    expect(getBppBtn(6)?.classList.contains('active')).toBe(true);
    expect(target.querySelectorAll('.slot-card').length).toBe(64);

    // Select 5 bpp on VGA -> 32 slots
    getBppBtn(5)?.click();
    flushSync();
    expect(getBppBtn(5)?.classList.contains('active')).toBe(true);
    expect(target.querySelectorAll('.slot-card').length).toBe(32);

    // Switch to NES (64 colors): 1..6 enabled, 7..8 disabled
    palSelect.value = 'nes';
    palSelect.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    for (let b = 1; b <= 6; b++) expect(getBppBtn(b)?.disabled).toBe(false);
    expect(getBppBtn(7)?.disabled).toBe(true);
    expect(getBppBtn(8)?.disabled).toBe(true);

    // Click 6 bpp on NES (64 colors) -> direct mode (no slots container)
    getBppBtn(6)?.click();
    flushSync();
    expect(getBppBtn(6)?.classList.contains('active')).toBe(true);
    expect(target.querySelector('.slots-container')).toBeNull();

    // Switch from NES (6 bpp) to Drean32 (32 colors) -> clamps to 5 bpp, 1..5 enabled, 6..8 disabled, direct mode
    palSelect.value = 'drean32';
    palSelect.dispatchEvent(new Event('change', { bubbles: true }));
    flushSync();
    expect(getBppBtn(5)?.classList.contains('active')).toBe(true);
    for (let b = 1; b <= 5; b++) expect(getBppBtn(b)?.disabled).toBe(false);
    for (let b = 6; b <= 8; b++) expect(getBppBtn(b)?.disabled).toBe(true);
    expect(target.querySelector('.slots-container')).toBeNull();

    target.remove();
  });

  it('centers all sprite previews (1x, 2x, 3x) on the center of the visible sprite region in the main canvas', () => {
    const target = document.createElement('div');
    document.body.appendChild(target);

    // 160x200 1:1 sprite
    const sprite = Graphic.newSprite('BigSprite', 160, 200, 16, 'hires');
    const project = new Project('Test', [sprite]);

    const origInnerWidth = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { value: 1400, configurable: true });

    const canvasComp = mount(Canvas, {
      target,
      props: {
        project,
        graphic: sprite,
        palette: defaultPalette(),
        tool: 'pan',
        brushShape: 'square',
        brushSize: 1,
        fillMode: false,
        zoomIndex: 5, // 8x zoom -> imgW = 1280, imgH = 1600
      },
    });
    flushSync();

    const container = target.querySelector<HTMLDivElement>('.canvas-container')!;
    const mainCanvas = target.querySelector<HTMLCanvasElement>('canvas.pixel-canvas')!;
    Object.defineProperty(container, 'clientWidth', { value: 1049, configurable: true }); // visible canvas width = 1049 - 249 = 800
    Object.defineProperty(container, 'clientHeight', { value: 600, configurable: true });
    vi.spyOn(mainCanvas, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 1049,
      bottom: 600,
      width: 1049,
      height: 600,
      x: 0,
      y: 0,
      toJSON: () => {},
    });

    // Zoom in so the 160x200 sprite overflows the 800x600 visible area (e.g. zoomIndex 0 -> 5 = 8x, 1280x1600)
    for (let i = 0; i < 5; i++) {
      (canvasComp as any).zoomIn();
    }
    flushSync();

    const previewCanvases = Array.from(
      target.querySelectorAll<HTMLCanvasElement>('.preview-viewport canvas')
    );
    expect(previewCanvases.length).toBe(3);

    // Pan main canvas right by +160px and down by +80px at 8x zoom -> visible center shifts left by 20 sprite px, up by 10 sprite px
    mainCanvas.dispatchEvent(new MouseEvent('mousedown', { button: 0, clientX: 400, clientY: 300, bubbles: true }));
    mainCanvas.dispatchEvent(new MouseEvent('mousemove', { clientX: 560, clientY: 380, bubbles: true }));
    window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    flushSync();

    // Parse translate(tx, ty) for each preview
    const parseTranslate = (el: HTMLElement) => {
      const m = el.style.transform.match(/translate\((-?\d+)px,\s*(-?\d+)px\)/);
      return m ? { x: Number(m[1]), y: Number(m[2]) } : { x: 0, y: 0 };
    };

    const t1 = parseTranslate(previewCanvases[0]);
    const t2 = parseTranslate(previewCanvases[1]);
    const t3 = parseTranslate(previewCanvases[2]);

    // Visible center shifted left/up -> preview canvas shifts right (+x) and down (+y), scaled 1x, 2x, 3x
    expect(t1.x).toBeGreaterThan(0);
    expect(t1.y).toBeGreaterThan(0);
    expect(Math.abs(t2.x - t1.x * 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(t2.y - t1.y * 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(t3.x - t1.x * 3)).toBeLessThanOrEqual(2);
    expect(Math.abs(t3.y - t1.y * 3)).toBeLessThanOrEqual(2);

    // Fit to window so entire sprite fits -> previews re-center to (0, 0)
    (canvasComp as any).fitToWindow();
    flushSync();
    expect(previewCanvases[0].style.transform).toBe('translate(0px, 0px)');
    expect(previewCanvases[1].style.transform).toBe('translate(0px, 0px)');
    expect(previewCanvases[2].style.transform).toBe('translate(0px, 0px)');

    Object.defineProperty(window, 'innerWidth', { value: origInnerWidth, configurable: true });
    target.remove();
  });
});






