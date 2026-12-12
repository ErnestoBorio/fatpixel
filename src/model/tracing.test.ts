import { describe, it, expect } from 'vitest';
import {
  clampTracingPlacement,
  createInitialTracingImage,
  calculateTracingScale,
} from './tracing';
import type { TracingImage } from './graphic';

describe('Tracing Image Model & Placement', () => {
  it('creates initial tracing image fitted inside sprite dimensions', () => {
    const tracing = createInitialTracingImage(24, 21, 100, 100, 'data:image/png;base64,...');
    expect(tracing.width).toBeCloseTo(21);
    expect(tracing.height).toBeCloseTo(21);
    expect(tracing.x).toBeCloseTo(1.5);
    expect(tracing.y).toBeCloseTo(0);
    expect(tracing.opacity).toBe(0.5);
    expect(tracing.naturalWidth).toBe(100);
    expect(tracing.naturalHeight).toBe(100);
  });

  it('clamps placement so at least part of the image is inside sprite area', () => {
    const graphicWidth = 24;
    const graphicHeight = 21;
    const w = 10;
    const h = 10;

    // Inside bounds remains unchanged
    const normal = clampTracingPlacement(5, 5, w, h, graphicWidth, graphicHeight);
    expect(normal.x).toBe(5);
    expect(normal.y).toBe(5);

    // Dragged too far left: must keep at least 1px inside (x + w >= 1 => x >= 1 - 10 = -9)
    const tooFarLeft = clampTracingPlacement(-50, 5, w, h, graphicWidth, graphicHeight);
    expect(tooFarLeft.x).toBe(-9);

    // Dragged too far right: must keep at least 1px inside (x <= graphicWidth - 1 = 23)
    const tooFarRight = clampTracingPlacement(50, 5, w, h, graphicWidth, graphicHeight);
    expect(tooFarRight.x).toBe(23);

    // Dragged too far up: y >= 1 - 10 = -9
    const tooFarUp = clampTracingPlacement(5, -50, w, h, graphicWidth, graphicHeight);
    expect(tooFarUp.y).toBe(-9);

    // Dragged too far down: y <= graphicHeight - 1 = 20
    const tooFarDown = clampTracingPlacement(5, 50, w, h, graphicWidth, graphicHeight);
    expect(tooFarDown.y).toBe(20);
  });

  it('scales from bottom-right keeping top-left anchored', () => {
    const current: TracingImage = {
      dataUrl: 'data:test',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      opacity: 0.5,
      naturalWidth: 100,
      naturalHeight: 100,
    };

    const scaled = calculateTracingScale({
      corner: 'br',
      mouseX: 20,
      mouseY: 20,
      current,
      graphicWidth: 24,
      graphicHeight: 21,
      preserveAspect: true,
    });

    expect(scaled.x).toBe(0);
    expect(scaled.y).toBe(0);
    expect(scaled.width).toBe(20);
    expect(scaled.height).toBe(20);
  });

  it('scales from top-left keeping bottom-right anchored', () => {
    const current: TracingImage = {
      dataUrl: 'data:test',
      x: 10,
      y: 10,
      width: 10,
      height: 10,
      opacity: 0.5,
      naturalWidth: 100,
      naturalHeight: 100,
    };

    // Bottom-right is at (20, 20). Dragging top-left to (5, 5) expands it to 15x15
    const scaled = calculateTracingScale({
      corner: 'tl',
      mouseX: 5,
      mouseY: 5,
      current,
      graphicWidth: 32,
      graphicHeight: 32,
      preserveAspect: true,
    });

    expect(scaled.width).toBe(15);
    expect(scaled.height).toBe(15);
    expect(scaled.x).toBe(5);
    expect(scaled.y).toBe(5);
  });

  it('allows non-uniform scaling when preserveAspect is false', () => {
    const current: TracingImage = {
      dataUrl: 'data:test',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      opacity: 0.5,
      naturalWidth: 100,
      naturalHeight: 100,
    };

    const scaled = calculateTracingScale({
      corner: 'br',
      mouseX: 25,
      mouseY: 15,
      current,
      graphicWidth: 32,
      graphicHeight: 32,
      preserveAspect: false,
    });

    expect(scaled.x).toBe(0);
    expect(scaled.y).toBe(0);
    expect(scaled.width).toBe(25);
    expect(scaled.height).toBe(15);
  });
});
