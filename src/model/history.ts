import type { Graphic, PixelBuffer } from './graphic';

export interface ProjectSnapshot {
  graphics: Graphic[];
  activeGraphicIndex: number;
}

/** The parts of a buffer that differ from a buffer of the next newer step. */
interface Patch {
  /** Position of the other buffer in the newer step. */
  base: number;
  /** Start and length of each changed run. */
  ranges: Uint32Array;
  /** The contents of all changed runs, one after another. */
  values: PixelBuffer;
}

/** Whole contents, the position of an identical buffer in the next newer step, or a patch. */
type StoredBuffer = PixelBuffer | number | Patch;

/** Used by the newest step, which nothing newer can describe. */
interface WholeStep {
  /** Everything but the pixels: names, sizes, palettes, layers... Never modified once stored. */
  graphics: Graphic[];
  /** Pixels of all graphics, in the order `Graphic.clone` goes through them. */
  buffers: PixelBuffer[];
  activeGraphicIndex: number;
}

interface Step extends Omit<WholeStep, 'buffers'> {
  buffers: StoredBuffer[];
  bytes: number;
}

// Rough memory use of the objects themselves, on top of the pixels in them
const STEP_OVERHEAD = 400;
const BUFFER_OVERHEAD = 200;
const GRAPHIC_OVERHEAD = 1200;

/** Unchanged runs shorter than this are stored too, as starting a new run takes more space. */
const MIN_GAP = 8;

function isBuffer(stored: StoredBuffer): stored is PixelBuffer {
  return stored instanceof Uint8Array || stored instanceof Uint16Array;
}

function sameShape(a: PixelBuffer, b: PixelBuffer | undefined): b is PixelBuffer {
  return b !== undefined && a.length === b.length && a.constructor === b.constructor;
}

function sameBuffer(a: PixelBuffer, b: PixelBuffer | undefined): boolean {
  if (a === b) return true;
  if (!sameShape(a, b)) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function sameData(a: any, b: any): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => sameData(a[key], b[key]));
}

/** Position of an equal item, trying the same position first as that's nearly always it. */
function findSame<T>(item: T, list: T[], position: number, same: (a: T, b: T) => boolean): number {
  if (position < list.length && same(item, list[position])) return position;
  return list.findIndex((other) => same(item, other));
}

function createPatch(target: PixelBuffer, newer: PixelBuffer[], base: number): Patch | null {
  const other = newer[base];
  if (!sameShape(target, other)) return null;

  const ranges: number[] = [];
  let count = 0;
  let start = -1;
  let end = -1; // Just after the last change of the current run
  const closeRun = () => {
    if (start < 0) return;
    ranges.push(start, end - start);
    count += end - start;
  };
  for (let i = 0; i < target.length; i++) {
    if (target[i] === other[i]) continue;
    if (start < 0 || i - end >= MIN_GAP) {
      closeRun();
      start = i;
    }
    end = i + 1;
  }
  closeRun();
  if (ranges.length * 4 + count * target.BYTES_PER_ELEMENT >= target.byteLength) return null;

  const values = target instanceof Uint8Array ? new Uint8Array(count) : new Uint16Array(count);
  for (let r = 0, at = 0; r < ranges.length; r += 2) {
    values.set(target.subarray(ranges[r], ranges[r] + ranges[r + 1]), at);
    at += ranges[r + 1];
  }
  return { base, ranges: Uint32Array.from(ranges), values };
}

function applyPatch({ base, ranges, values }: Patch, newer: PixelBuffer[]): PixelBuffer {
  const result = newer[base].slice();
  for (let r = 0, at = 0; r < ranges.length; r += 2) {
    result.set(values.subarray(at, at + ranges[r + 1]), ranges[r]);
    at += ranges[r + 1];
  }
  return result;
}

function sizeOf(step: Omit<Step, 'bytes'>, newer?: WholeStep): number {
  let bytes = STEP_OVERHEAD + (step.graphics.length + step.buffers.length) * 8;
  for (const stored of step.buffers) {
    if (typeof stored === 'number') continue;
    bytes += BUFFER_OVERHEAD;
    bytes += isBuffer(stored)
      ? stored.byteLength
      : BUFFER_OVERHEAD + stored.ranges.byteLength + stored.values.byteLength;
  }
  for (const g of step.graphics) {
    if (newer?.graphics.includes(g)) continue;
    bytes += GRAPHIC_OVERHEAD;
    const image = g.tracingImage?.dataUrl;
    if (image && !newer?.graphics.some((n) => n.tracingImage?.dataUrl === image)) {
      bytes += image.length;
    }
  }
  return bytes;
}

/**
 * A stack of snapshots where only the newest one is kept whole. Each older one is stored as its
 * differences from the next newer one, so a brush stroke takes about as much as the pixels it
 * changed. Since nothing depends on the oldest snapshot, it can be dropped at any time.
 */
class SnapshotStack {
  bytes = 0;
  private steps: Step[] = [];
  private newest: WholeStep | null = null;

  get length(): number {
    return this.steps.length;
  }

  /** Adds a copy of the snapshot. Only what changed since the previous one is actually copied. */
  push(snapshot: ProjectSnapshot): void {
    const previous = this.newest;
    const buffers: PixelBuffer[] = [];
    const graphics = snapshot.graphics.map((g, i) => {
      const bare = g.clone((buffer) => {
        const same = previous
          ? findSame<PixelBuffer>(buffer, previous.buffers, buffers.length, sameBuffer)
          : -1;
        buffers.push(same >= 0 ? previous!.buffers[same] : buffer.slice());
        return buffer.slice(0, 0);
      });
      const same = previous ? findSame(bare, previous.graphics, i, sameData) : -1;
      return same >= 0 ? previous!.graphics[same] : bare;
    });

    const whole = { graphics, buffers, activeGraphicIndex: snapshot.activeGraphicIndex };
    if (previous) {
      this.replaceTop({
        ...previous,
        buffers: previous.buffers.map((buffer, i) => {
          const same = findSame(buffer, buffers, i, sameBuffer);
          return same >= 0 ? same : (createPatch(buffer, buffers, i) ?? buffer);
        }),
      }, whole);
    }
    this.newest = whole;
    this.steps.push({ ...whole, bytes: 0 });
    this.replaceTop(whole);
  }

  /** Removes the newest snapshot. The result shares nothing with the ones still stored. */
  pop(): ProjectSnapshot | null {
    const whole = this.newest;
    const removed = this.steps.pop();
    if (!whole || !removed) return null;
    this.bytes -= removed.bytes;

    const next = this.steps.at(-1);
    this.newest = next
      ? {
          ...next,
          buffers: next.buffers.map((stored) => {
            if (typeof stored === 'number') return whole.buffers[stored];
            return isBuffer(stored) ? stored : applyPatch(stored, whole.buffers);
          }),
        }
      : null;
    if (this.newest) this.replaceTop(this.newest);

    let at = 0;
    return {
      graphics: whole.graphics.map((g) => g.clone(() => whole.buffers[at++].slice())),
      activeGraphicIndex: whole.activeGraphicIndex,
    };
  }

  dropOldest(): void {
    this.bytes -= this.steps.shift()?.bytes ?? 0;
    if (this.steps.length === 0) this.newest = null;
  }

  clear(): void {
    this.steps = [];
    this.newest = null;
    this.bytes = 0;
  }

  private replaceTop(step: Omit<Step, 'bytes'>, newer?: WholeStep): void {
    const { graphics, buffers, activeGraphicIndex } = step;
    const bytes = sizeOf(step, newer);
    const top = this.steps.length - 1;
    this.bytes += bytes - this.steps[top].bytes;
    this.steps[top] = { graphics, buffers, activeGraphicIndex, bytes };
  }
}

export const DEFAULT_HISTORY_BYTES = 50 * 1024 * 1024;

/**
 * Undo and redo steps, limited by the memory they use instead of by their number.
 * Snapshots passed in can be the live project: they are copied as needed, never kept or changed.
 */
export class History {
  private undoStack = new SnapshotStack();
  private redoStack = new SnapshotStack();
  private maxBytes: number;

  constructor(maxBytes = DEFAULT_HISTORY_BYTES) {
    this.maxBytes = maxBytes;
  }

  /** Records the state before a change. The latest step is kept even if it exceeds the limit. */
  pushSnapshot(snapshot: ProjectSnapshot): void {
    this.redoStack.clear();
    this.undoStack.push(snapshot);
    while (this.undoStack.length > 1 && this.undoStack.bytes > this.maxBytes) {
      this.undoStack.dropOldest();
    }
  }

  undo(currentState: ProjectSnapshot): ProjectSnapshot | null {
    if (!this.canUndo()) return null;
    this.redoStack.push(currentState);
    return this.undoStack.pop();
  }

  redo(currentState: ProjectSnapshot): ProjectSnapshot | null {
    if (!this.canRedo()) return null;
    this.undoStack.push(currentState);
    return this.redoStack.pop();
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undoLen(): number {
    return this.undoStack.length;
  }

  /** Approximate memory used by all steps. */
  get bytes(): number {
    return this.undoStack.bytes + this.redoStack.bytes;
  }

  clear(): void {
    this.undoStack.clear();
    this.redoStack.clear();
  }
}
