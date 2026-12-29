/**
 * Drag and drop reordering for a vertical list, shared by the graphics and layers lists.
 * Tracks which item is being dragged and where the insertion line goes.
 */
export class ListReorder {
  draggedIdx = $state<number | null>(null);
  /** Position the dragged item would be inserted at, from 0 to the number of items. */
  private insertPos = $state<number | null>(null);
  private itemSelector: string;
  private count: () => number;
  private onReorder: (fromIdx: number, toIdx: number) => void;

  constructor(
    itemSelector: string,
    count: () => number,
    onReorder: (fromIdx: number, toIdx: number) => void
  ) {
    this.itemSelector = itemSelector;
    this.count = count;
    this.onReorder = onReorder;
  }

  /** Insertion position, or null if dropping there would leave the item where it is. */
  private get target(): number | null {
    if (this.draggedIdx === null || this.insertPos === null) return null;
    if (this.insertPos === this.draggedIdx || this.insertPos === this.draggedIdx + 1) return null;
    return this.insertPos;
  }

  isDropBefore(idx: number): boolean {
    return this.target === idx;
  }

  isDropAfter(idx: number): boolean {
    return idx === this.count() - 1 && this.target === this.count();
  }

  start = (e: DragEvent, idx: number) => {
    this.draggedIdx = idx;
    this.insertPos = null;
    if (e.dataTransfer) {
      e.dataTransfer.setData('text/plain', String(idx));
      e.dataTransfer.effectAllowed = 'move';
    }
  };

  overItem = (e: DragEvent, idx: number) => {
    if (this.draggedIdx === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const isTop = rect.height > 0
      ? (e.clientY - rect.top) < rect.height / 2
      : (e.clientY ? e.clientY < (idx + 0.5) * 40 : idx < this.draggedIdx);
    this.insertPos = isTop ? idx : idx + 1;
  };

  overList = (e: DragEvent) => {
    if (this.draggedIdx === null) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'move';
    }
    const items = (e.currentTarget as HTMLElement).querySelectorAll(this.itemSelector);
    if (items.length === 0) return;
    const top = items[0].getBoundingClientRect().top;
    const bottom = items[items.length - 1].getBoundingClientRect().bottom;
    if (bottom > 0 && e.clientY > bottom) {
      this.insertPos = this.count();
    } else if (top > 0 && e.clientY < top) {
      this.insertPos = 0;
    }
  };

  leave = (e: DragEvent) => {
    if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) {
      this.insertPos = null;
    }
  };

  drop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const from = this.draggedIdx;
    const target = this.target;
    this.end();
    if (from !== null && target !== null) {
      this.onReorder(from, target > from ? target - 1 : target);
    }
  };

  end = () => {
    this.draggedIdx = null;
    this.insertPos = null;
  };
}
