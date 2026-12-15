import { describe, expect, it } from "vitest";
import { canvasPixelSize } from "@/lib/canvas";

describe("canvas pixel sizing", () => {
  it("keeps measured CSS sizes as whole pixels", () => {
    expect(canvasPixelSize(446, 520)).toEqual({ width: 446, height: 520 });
  });

  it("floors fractional measurements instead of rounding up", () => {
    expect(canvasPixelSize(366.4, 489.516)).toEqual({ width: 366, height: 489 });
  });

  it("never hands the renderer a zero or negative drawing buffer", () => {
    expect(canvasPixelSize(0, 0)).toEqual({ width: 1, height: 1 });
    expect(canvasPixelSize(-12, 0)).toEqual({ width: 1, height: 1 });
  });

  it("falls back to one pixel when a measurement is not finite", () => {
    expect(canvasPixelSize(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ width: 1, height: 1 });
  });
});
