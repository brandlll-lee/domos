import { expect, test } from "vitest";
import { advanceText } from "../src/web/stream-text.ts";

test("streamed text advances at a bounded adaptive speed and finishes", () => {
  let shown = 0;
  let velocity = 0;
  for (let frame = 0; frame < 600; frame++) {
    const next = advanceText(shown, velocity, 320, 1 / 60);
    expect(next.shown).toBeGreaterThanOrEqual(shown);
    expect(next.shown - shown).toBeLessThanOrEqual(2000 / 60);
    shown = next.shown;
    velocity = next.velocity;
  }
  expect(shown).toBe(320);
});

test("streamed text bounds a frame after suspension", () => {
  expect(advanceText(0, 2000, 10000, 10).shown).toBeLessThanOrEqual(100);
  expect(advanceText(320, 100, 100, 1 / 60)).toEqual({
    shown: 100,
    velocity: 0,
  });
});
