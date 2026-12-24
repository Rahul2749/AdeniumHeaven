import test from "node:test";
import assert from "node:assert/strict";
import { productNumbers } from "../src/commerce/productNumbers.js";
import {
  cropGeometry,
  cropPanUpdate,
  initialCrop,
} from "../src/commerce/photoCrop.js";

test("queued photo drag updates survive pointer release and preserve crop bounds", () => {
  const drag = { current: { startX: 150, startY: 150, x: 50, y: 50 } };
  const point = { x: 50, y: 70 },
    frame = { width: 320, height: 320 };
  const crop = { ...initialCrop, shape: "square", zoom: 2 };
  const update = cropPanUpdate(
    drag.current,
    point,
    cropGeometry(600, 800, crop, 640, true),
    frame,
  );
  // Pointer-up/lost capture happens before React processes the pending update.
  drag.current = null;
  point.x = point.y = 0;
  frame.width = frame.height = 0;
  const result = update(crop);
  assert(Math.abs(result.x - 81.25) < 0.001);
  assert(Math.abs(result.y - 65) < 0.001);
  assert.equal(result.zoom, 2);

  const unzoomed = { ...initialCrop, shape: "square" };
  const move = (x, y) =>
    cropPanUpdate(
      { startX: 0, startY: 0, x: 50, y: 50 },
      { x, y },
      cropGeometry(600, 800, unzoomed, 640, true),
      { width: 320, height: 320 },
    )(unzoomed);
  assert.equal(move(10000, 10000).x, 50, "a fitted axis must not move");
  assert.equal(move(10000, 10000).y, 0);
  assert.equal(move(-10000, -10000).y, 100);
});

test("product editor saves exact paise, including decimal drafts and boundary values", () => {
  for (const [amount, paise] of [
    ["617.50", 61750],
    ["0.29", 29],
    [".50", 50],
    ["12.", 1200],
    ["000.08", 8],
    ["1000000", 100000000],
  ]) {
    assert.deepEqual(
      productNumbers({ price: amount, discount: "05", stock: "12" }, "batch"),
      { price: paise, discount: 5, stock: 12 },
    );
  }
});

test("product editor rejects incomplete, excessive and fractional inventory values", () => {
  const valid = { price: "650", discount: "5", stock: "8" };
  for (const [field, value] of [
    ["price", ""],
    ["price", "1e3"],
    ["price", "-1"],
    ["price", "1.234"],
    ["price", "1000000.01"],
    ["discount", "91"],
    ["discount", "0.5"],
    ["discount", ""],
    ["stock", "1.5"],
    ["stock", "10001"],
    ["stock", "-1"],
  ]) {
    assert.throws(() => productNumbers({ ...valid, [field]: value }, "batch"));
  }
  assert.throws(() => productNumbers(valid, "exact"), /between 0 and 1/);
  assert.equal(productNumbers({ ...valid, stock: "1" }, "exact").stock, 1);
});

test("crop export respects orientation, bounds and never leaves uncovered edges", () => {
  for (const rotation of [0, 1, 2, 3])
    for (const shape of ["original", "square", "portrait", "landscape"])
      for (const zoom of [1, 1.7, 3])
        for (const alignment of [0, 50, 100]) {
          const crop = {
            rotation,
            shape,
            zoom,
            x: alignment,
            y: 100 - alignment,
          };
          const g = cropGeometry(600, 800, crop);
          assert(g.width <= 1440 && g.height <= 1440);
          assert(
            g.scale <= 1.002,
            "export should not enlarge the available source crop",
          );
          assert(g.x <= 0.001 && g.y <= 0.001);
          assert(g.x + g.rotatedWidth * g.scale >= g.width - 0.001);
          assert(g.y + g.rotatedHeight * g.scale >= g.height - 0.001);
        }
  assert.deepEqual(
    [
      cropGeometry(600, 800, initialCrop).width,
      cropGeometry(600, 800, initialCrop).height,
    ],
    [600, 800],
  );
  const rotated = cropGeometry(600, 800, { ...initialCrop, rotation: 1 });
  assert.deepEqual([rotated.width, rotated.height], [800, 600]);
});
