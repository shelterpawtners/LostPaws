import { expect, test } from "vitest";
import { photoSize } from "./shelter-pet-photo";

test("a large photo is scaled to 1600 on its longest edge", () => {
  expect(photoSize(4032, 3024)).toEqual({ width: 1600, height: 1200 });
  expect(photoSize(3024, 4032)).toEqual({ width: 1200, height: 1600 });
});

test("a small photo keeps its size", () => {
  expect(photoSize(800, 600)).toEqual({ width: 800, height: 600 });
});
