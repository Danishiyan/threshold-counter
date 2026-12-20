import test from "node:test";
import assert from "node:assert/strict";
import { Tracker, crossings } from "../docs/core.mjs";
const gate = [0, 100, 200, 100];
const box = (y, x = 80, score = 0.9) => ({
  x: x - 20,
  y: y - 85,
  w: 40,
  h: 100,
  score,
});
function run(positions, g = gate) {
  const tracker = new Tracker();
  return crossings(
    positions.map((p, i) => {
      const time = i / 10;
      return {
        time,
        boxes: tracker.update(typeof p === "number" ? [box(p)] : p, time),
      };
    }),
    g,
  ).map((e) => e.direction);
}
for (const [name, path, want] of [
  ["approach and turn", [60, 90, 99, 101, 95, 70], []],
  ["one outlier", [70, 95, 110, 90, 80], []],
  ["return trip", [70, 90, 110, 130, 120, 100, 80, 60], ["IN", "OUT"]],
  ["brief occlusion", [60, 80, [], [], 125, 140], ["IN"]],
  ["jump across gate", [55, 115, 150], ["IN"]],
  ["lost identity", [70, 80, ...Array(8).fill([]), 125, 140], []],
  ["line jitter", [80, 98, 102, 99, 103, 97, 110, 115, 98, 101], ["IN"]],
  ["outside endpoints", [80, 90, 110, 130].map((y) => [box(y, 255)]), []],
  [
    "weak detections alone",
    [80, 90, 110, 120].map((y) => [box(y, 80, 0.2)]),
    [],
  ],
  ["weak continuation", [70, 90, [box(110, 80, 0.2)], 130], ["IN"]],
  [
    "opposite traffic",
    [60, 80, 110, 130].map((y) => [box(y), box(200 - y, 160)]),
    ["IN", "OUT"],
  ],
])
  test(name, () => assert.deepEqual(run(path), want));
test("reverse normal", () =>
  assert.deepEqual(run([60, 80, 110, 120], [200, 100, 0, 100]), ["OUT"]));
test("vertical", () =>
  assert.deepEqual(
    run(
      [60, 80, 110, 130].map((x) => [box(90, x)]),
      [100, 200, 100, 0],
    ),
    ["IN"],
  ));
import { stabilise } from "../docs/core.mjs";
test("median removes a single height spike without mutating the source", () => {
  const f = [100, 100, 220, 100, 100].map((h, i) => ({
    time: i / 10,
    boxes: [{ ...box(80), h, id: 1 }],
  }));
  assert.equal(stabilise(f)[2].boxes[0].h, 100);
  assert.equal(f[2].boxes[0].h, 220);
});
test("no smoothing over a detection gap", () => {
  const f = [0, 0.1, 0.5].map((time, i) => ({
    time,
    boxes: [{ ...box(80), id: 1, h: i === 1 ? 220 : 100 }],
  }));
  assert.equal(stabilise(f)[1].boxes[0].h, 220);
});
test("diagonal finite segment", () =>
  assert.deepEqual(run([40, 60, 100, 120], [0, 0, 200, 200]), ["IN"]));
test("initially astride the line", () =>
  assert.deepEqual(run([100, 101, 120, 140]), []));
test("no double count on shallow reversal", () =>
  assert.deepEqual(run([75, 106, 107, 94, 93, 115, 130]), ["IN"]));
