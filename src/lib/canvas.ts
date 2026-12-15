// Renderer sizing helpers shared by the 3D viewport and its unit tests.
// A WebGL drawing buffer of zero (or a negative) pixels throws inside three and leaves the
// canvas blank, so every size handed to a renderer goes through here first.

export interface CanvasPixelSize {
  width: number;
  height: number;
}

/** Coerce a measured CSS size into a positive, whole-pixel drawing-buffer size. */
export function canvasPixelSize(width: number, height: number): CanvasPixelSize {
  return {
    width: Number.isFinite(width) ? Math.max(1, Math.floor(width)) : 1,
    height: Number.isFinite(height) ? Math.max(1, Math.floor(height)) : 1,
  };
}
