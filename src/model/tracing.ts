import type { TracingImage } from './graphic';

export interface TracingScaleParams {
  corner: 'tl' | 'tr' | 'br' | 'bl';
  mouseX: number;
  mouseY: number;
  current: TracingImage;
  graphicWidth: number;
  graphicHeight: number;
  preserveAspect: boolean;
}

/**
 * Ensures that at least 1 pixel of the tracing image is inside the sprite bounds.
 */
export function clampTracingPlacement(
  x: number,
  y: number,
  width: number,
  height: number,
  graphicWidth: number,
  graphicHeight: number
): { x: number; y: number } {
  const minX = 1 - width;
  const maxX = graphicWidth - 1;
  const minY = 1 - height;
  const maxY = graphicHeight - 1;

  const clampedX = Math.max(minX, Math.min(maxX, x));
  const clampedY = Math.max(minY, Math.min(maxY, y));
  return { x: clampedX, y: clampedY };
}

/**
 * Creates an initial TracingImage object fitted and centered within the sprite bounds.
 */
export function createInitialTracingImage(
  graphicWidth: number,
  graphicHeight: number,
  naturalWidth: number,
  naturalHeight: number,
  dataUrl: string
): TracingImage {
  const scale = Math.min(graphicWidth / naturalWidth, graphicHeight / naturalHeight);
  const width = Math.max(1, naturalWidth * scale);
  const height = Math.max(1, naturalHeight * scale);
  const x = (graphicWidth - width) / 2;
  const y = (graphicHeight - height) / 2;

  return {
    dataUrl,
    x,
    y,
    width,
    height,
    opacity: 0.5,
    naturalWidth,
    naturalHeight,
  };
}

/**
 * Computes updated tracing image position and dimensions when dragging a corner handle.
 * The opposite corner stays anchored in place.
 */
export function calculateTracingScale(params: TracingScaleParams): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  const { corner, mouseX, mouseY, current, graphicWidth, graphicHeight, preserveAspect } = params;
  const origX = current.x;
  const origY = current.y;
  const origW = current.width;
  const origH = current.height;

  // Identify anchor (opposite corner) and direction
  let anchorX = 0;
  let anchorY = 0;
  let dirX = 1;
  let dirY = 1;

  switch (corner) {
    case 'br':
      anchorX = origX;
      anchorY = origY;
      dirX = 1;
      dirY = 1;
      break;
    case 'bl':
      anchorX = origX + origW;
      anchorY = origY;
      dirX = -1;
      dirY = 1;
      break;
    case 'tr':
      anchorX = origX;
      anchorY = origY + origH;
      dirX = 1;
      dirY = -1;
      break;
    case 'tl':
      anchorX = origX + origW;
      anchorY = origY + origH;
      dirX = -1;
      dirY = -1;
      break;
  }

  const spanX = (mouseX - anchorX) * dirX;
  const spanY = (mouseY - anchorY) * dirY;

  const R = current.naturalWidth > 0 && current.naturalHeight > 0
    ? current.naturalWidth / current.naturalHeight
    : origW / origH;

  let newW = Math.max(1, spanX);
  let newH = Math.max(1, spanY);

  if (preserveAspect && R > 0) {
    if (spanX / R > spanY) {
      newW = Math.max(1, spanX);
      newH = Math.max(1, newW / R);
    } else {
      newH = Math.max(1, spanY);
      newW = Math.max(1, newH * R);
    }
  }

  const newX = dirX === 1 ? anchorX : anchorX - newW;
  const newY = dirY === 1 ? anchorY : anchorY - newH;

  const clamped = clampTracingPlacement(newX, newY, newW, newH, graphicWidth, graphicHeight);

  return {
    x: clamped.x,
    y: clamped.y,
    width: newW,
    height: newH,
  };
}

/**
 * Reads a File (PNG, JPEG, etc.), rescales if overly large to save memory/storage,
 * and returns the data URL and natural dimensions.
 */
export function readTracingImageFile(file: File): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Failed to decode image'));
      img.onload = () => {
        const width = img.naturalWidth || img.width;
        const height = img.naturalHeight || img.height;
        if (width <= 0 || height <= 0) {
          reject(new Error('Invalid image dimensions'));
          return;
        }

        const maxDim = 1024;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(width * scale);
          canvas.height = Math.round(height * scale);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const isJpeg = file.type === 'image/jpeg' || file.name.toLowerCase().endsWith('.jpg') || file.name.toLowerCase().endsWith('.jpeg');
            const dataUrl = canvas.toDataURL(isJpeg ? 'image/jpeg' : 'image/png', 0.85);
            resolve({ dataUrl, width, height });
            return;
          }
        }

        resolve({
          dataUrl: reader.result as string,
          width,
          height,
        });
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}
