import { describe, it, expect } from 'vitest';
import { Graphic } from './graphic';
import { History, type ProjectSnapshot } from './history';

/** Repeatable pseudo-random numbers, so failures can be reproduced. */
function randomizer(seed: number) {
  return (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * max);
  };
}

/** Everything in a state as text, which is a full copy and quick to compare. */
const fullCopy = (s: ProjectSnapshot | null): string | null =>
  s && JSON.stringify([s.activeGraphicIndex, s.graphics.map((g) => g.toJson())]);

function randomEdit(state: ProjectSnapshot, random: (max: number) => number): void {
  const { graphics } = state;
  const at = random(graphics.length);
  const g = graphics[at];
  const edits: (() => unknown)[] = [
    () => g.set(random(g.sheetWidth()), random(g.sheetHeight()), random(4)),
    () => g.set(random(g.sheetWidth()), random(g.sheetHeight()), random(4)),
    () => g.setScreenChar(random(5), random(5), random(256)),
    () => g.setScreenCellColors(random(5), random(5), [random(16), random(16)]),
    () => g.shiftPixels(1, 0),
    () => g.clear(),
    () => g.resize(4 + random(8), 4 + random(8)),
    () => g.setBpp(random(2) ? 2 : 8),
    () => (g.name = `name ${random(5)}`),
    () => g.layers.length < 5 && g.addLayer(),
    () => g.layers.length < 5 && g.duplicateLayer(random(g.layers.length)),
    () => g.deleteLayer(random(g.layers.length)),
    () => g.moveLayer(random(g.layers.length), random(g.layers.length)),
    () => (g.activeLayerIndex = random(g.layers.length)),
    () => (g.activeLayer.visible = !g.activeLayer.visible),
    () => graphics.length < 6 && graphics.splice(at, 0, g.clone()),
    () => graphics.length > 1 && graphics.splice(at, 1),
    () => graphics.reverse(),
    () => (state.activeGraphicIndex = random(graphics.length)),
  ];
  edits[random(edits.length)]();
}

describe('undo history', () => {
  it('restores exactly the same states as full copies would, after any mix of edits', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const random = randomizer(seed);
      const history = new History();
      const undos: (string | null)[] = [];
      const redos: (string | null)[] = [];
      let live: ProjectSnapshot = {
        graphics: [
          Graphic.newSprite('a', 8, 8, 4),
          Graphic.newScreen('b', 5, 5),
          Graphic.newCharset('c', 4, 4, 8, 4),
        ],
        activeGraphicIndex: 0,
      };

      for (let step = 0; step < 150; step++) {
        const action = random(10);
        if (action < 6) {
          history.pushSnapshot(live);
          undos.push(fullCopy(live));
          redos.length = 0;
          randomEdit(live, random);
        } else {
          const [from, to] = action < 9 ? [undos, redos] : [redos, undos];
          const before = fullCopy(live);
          const restored = action < 9 ? history.undo(live) : history.redo(live);
          const expected = from.pop();
          if (!expected) {
            expect(restored).toBeNull();
            continue;
          }
          to.push(before);
          expect(fullCopy(restored), `seed ${seed}, step ${step}`).toBe(expected);
          live = restored!;
          // Editing what was restored must not reach the stored steps
          for (const g of live.graphics) g.clear();
        }
      }
      while (undos.length) expect(fullCopy(history.undo(live))).toBe(undos.pop());
      expect(history.undo(live)).toBeNull();
    }
  });

  it('stores a stroke as little more than its changed pixels', () => {
    const graphics = Array.from({ length: 10 }, (_, i) => Graphic.newSprite(`s${i}`, 160, 200, 256));
    const history = new History();
    const state = { graphics, activeGraphicIndex: 0 };
    history.pushSnapshot(state);
    const whole = history.bytes;
    expect(whole).toBeGreaterThan(320_000);
    for (let i = 0; i < 100; i++) {
      for (let x = 0; x < 20; x++) graphics[i % 10].set(x, i, 5);
      history.pushSnapshot(state);
    }
    expect(history.undoLen()).toBe(101);
    expect(history.bytes - whole).toBeLessThan(100 * 2500);
  });

  it('drops the oldest steps when it reaches the memory limit, and frees their memory', () => {
    const g = Graphic.newSprite('s', 100, 100, 256);
    const history = new History(60_000);
    const state = { graphics: [g], activeGraphicIndex: 0 };
    for (let i = 1; i <= 50; i++) {
      history.pushSnapshot(state);
      g.pixels.fill(i); // Every pixel changes, so nothing can be shared
    }
    expect(history.bytes).toBeLessThanOrEqual(60_000);
    const kept = history.undoLen();
    expect(kept).toBeGreaterThan(2);
    expect(kept).toBeLessThan(6);
    let current: ProjectSnapshot = state;
    for (let i = 0; i < kept; i++) {
      current = history.undo(current)!;
      expect(current.graphics[0].get(99, 99)).toBe(49 - i);
    }
    expect(history.undo(current)).toBeNull();
    history.clear();
    expect(history.bytes).toBe(0);
  });

  it('keeps the latest step even if it alone exceeds the limit', () => {
    const g = Graphic.newSprite('s', 100, 100, 256);
    const history = new History(10);
    history.pushSnapshot({ graphics: [g], activeGraphicIndex: 0 });
    history.pushSnapshot({ graphics: [g], activeGraphicIndex: 0 });
    expect(history.undoLen()).toBe(1);
  });

  it('counts a tracing image only once while it stays the same', () => {
    const g = Graphic.newSprite('s', 4, 4);
    const image = { x: 0, y: 0, width: 1, height: 1, opacity: 1, naturalWidth: 1, naturalHeight: 1 };
    g.tracingImage = { ...image, dataUrl: 'a'.repeat(100_000) };
    const history = new History();
    const state = { graphics: [g], activeGraphicIndex: 0 };
    for (let i = 0; i < 10; i++) {
      history.pushSnapshot(state);
      g.tracingImage = { ...g.tracingImage, x: i + 1 };
    }
    expect(history.bytes).toBeGreaterThan(100_000);
    expect(history.bytes).toBeLessThan(150_000);
    g.tracingImage = { ...image, dataUrl: 'b'.repeat(100_000) };
    history.pushSnapshot(state);
    expect(history.bytes).toBeGreaterThan(200_000);
  });
});
