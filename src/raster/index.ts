export type BrushShape = 'square' | 'round';

export interface Point {
  x: number;
  y: number;
}

export const ZOOM_LEVELS = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 40, 48, 64];

export function linePoints(x0: number, y0: number, x1: number, y1: number): Point[] {
  const points: Point[] = [];
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;

  let cx = x0;
  let cy = y0;

  while (true) {
    points.push({ x: cx, y: cy });
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      cx += sx;
    }
    if (e2 <= dx) {
      err += dx;
      cy += sy;
    }
  }

  return points;
}

export function snapLine(x0: number, y0: number, x1: number, y1: number, aspect: number = 1.0): Point {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const vax = Math.abs(dx) * aspect;
  const vay = Math.abs(dy);

  if (vax === 0 && vay === 0) return { x: x1, y: y1 };

  if (vay < vax * 0.414) {
    return { x: x1, y: y0 };
  } else if (vax < vay * 0.414) {
    return { x: x0, y: y1 };
  } else {
    const vd = Math.round((vax + vay) / 2);
    const targetDx = Math.round(vd / aspect);
    const targetDy = vd;
    return {
      x: x0 + Math.sign(dx) * targetDx,
      y: y0 + Math.sign(dy) * targetDy,
    };
  }
}

export function brushOffsets(shape: BrushShape, size: number): Point[] {
  if (size <= 1) return [{ x: 0, y: 0 }];

  const offsets: Point[] = [];
  const half = Math.floor(size / 2);
  const isEven = size % 2 === 0;
  const min = -half;
  const max = isEven ? half - 1 : half;

  if (shape === 'square') {
    for (let dy = min; dy <= max; dy++) {
      for (let dx = min; dx <= max; dx++) {
        offsets.push({ x: dx, y: dy });
      }
    }
  } else {
    // Round brush
    const r = (size - 1) / 2;
    const rSq = r * r + 0.25;
    for (let dy = min; dy <= max; dy++) {
      for (let dx = min; dx <= max; dx++) {
        const cx = isEven ? dx + 0.5 : dx;
        const cy = isEven ? dy + 0.5 : dy;
        if (cx * cx + cy * cy <= rSq) {
          offsets.push({ x: dx, y: dy });
        }
      }
    }
  }

  return offsets;
}

export function brushPoints(shape: BrushShape, size: number, x: number, y: number): Point[] {
  return brushOffsets(shape, size).map((o) => ({ x: x + o.x, y: y + o.y }));
}

export function rectPoints(x0: number, y0: number, x1: number, y1: number, filled: boolean): Point[] {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const points: Point[] = [];

  if (filled) {
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        points.push({ x, y });
      }
    }
  } else {
    for (let x = minX; x <= maxX; x++) {
      points.push({ x, y: minY });
      if (minY !== maxY) points.push({ x, y: maxY });
    }
    for (let y = minY + 1; y < maxY; y++) {
      points.push({ x: minX, y });
      if (minX !== maxX) points.push({ x: maxX, y });
    }
  }

  return points;
}

/**
 * Ellipse inscribed in the box between two corners, inclusive (Zingl's integer algorithm).
 * Works for odd and even sizes, and never draws outside the box.
 */
export function ellipsePoints(x0: number, y0: number, x1: number, y1: number, filled: boolean): Point[] {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const a = maxX - minX;
  const b = maxY - minY;
  if (a === 0 || b === 0) {
    return rectPoints(x0, y0, x1, y1, filled);
  }

  // Leftmost and rightmost outline pixels of each row, used to fill
  const rowStart = new Array<number>(b + 1).fill(Infinity);
  const rowEnd = new Array<number>(b + 1).fill(-Infinity);
  const outline: Point[] = [];
  const visited = new Set<number>();
  const plot = (x: number, y: number) => {
    if (x < minX || x > maxX || y < minY || y > maxY) return;
    const row = y - minY;
    const key = row * (a + 1) + (x - minX);
    if (visited.has(key)) return;
    visited.add(key);
    outline.push({ x, y });
    rowStart[row] = Math.min(rowStart[row], x);
    rowEnd[row] = Math.max(rowEnd[row], x);
  };

  const oddB = b & 1;
  let dx = 4 * (1 - a) * b * b;
  let dy = 4 * (oddB + 1) * a * a;
  let err = dx + dy + oddB * a * a;
  const stepX = 8 * b * b;
  const stepY = 8 * a * a;

  // Start at the middle rows, on the left and right edges, and work towards top and bottom
  let left = minX;
  let right = maxX;
  let bottom = minY + Math.floor((b + 1) / 2);
  let top = bottom - oddB;

  do {
    plot(right, bottom);
    plot(left, bottom);
    plot(left, top);
    plot(right, top);
    const e2 = 2 * err;
    if (e2 <= dy) {
      bottom++;
      top--;
      dy += stepY;
      err += dy;
    }
    if (e2 >= dx || 2 * err > dy) {
      left++;
      right--;
      dx += stepX;
      err += dx;
    }
  } while (left <= right);

  // Very narrow ellipses finish early: extend the tips to the top and bottom edges
  while (bottom - top <= b) {
    plot(left - 1, bottom);
    plot(right + 1, bottom++);
    plot(left - 1, top);
    plot(right + 1, top--);
  }

  if (!filled) return outline;

  const points: Point[] = [];
  for (let row = 0; row <= b; row++) {
    for (let x = rowStart[row]; x <= rowEnd[row]; x++) {
      points.push({ x, y: minY + row });
    }
  }
  return points;
}

export function floodFill(
  width: number,
  height: number,
  getPixel: (x: number, y: number) => number | null,
  startX: number,
  startY: number,
  targetValue: number
): Point[] {
  const originVal = getPixel(startX, startY);
  if (originVal === null || originVal === targetValue) return [];

  const filled: Point[] = [];
  const visited = new Uint8Array(width * height);
  const queue: [number, number][] = [[startX, startY]];
  visited[startY * width + startX] = 1;

  while (queue.length > 0) {
    const [x, y] = queue.pop()!;
    filled.push({ x, y });

    const neighbors: [number, number][] = [
      [x + 1, y],
      [x - 1, y],
      [x, y + 1],
      [x, y - 1],
    ];

    for (const [nx, ny] of neighbors) {
      if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
        const idx = ny * width + nx;
        if (!visited[idx] && getPixel(nx, ny) === originVal) {
          visited[idx] = 1;
          queue.push([nx, ny]);
        }
      }
    }
  }

  return filled;
}
