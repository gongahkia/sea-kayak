import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRippleField } from '../sea-kayak-app/app/lib/ripples.ts';

test('a tap spreads outward from the hit point and the water settles', () => {
  const field = createRippleField(360, 260);
  assert.equal(field.update(0), false);
  field.tap(125, 91, 10);
  const row = Math.floor(91 / field.spacing) * field.columns;
  const start = row + Math.floor(125 / field.spacing);
  const crest = () => {
    const line = field.values.subarray(start, row + field.columns);
    return line.indexOf(Math.max(...line)) * field.spacing;
  };
  assert.equal(field.update(10), true);
  assert.ok(crest() > 0 && crest() < 10);
  field.update(310);
  assert.ok(crest() > 40 && crest() < 90);
  assert.equal(field.values[start], 0);
  assert.equal(field.update(2010), false);
  assert.ok(field.values.every(value => value === 0));
});

test('crossing wave crests reinforce each other and troughs can cancel crests', () => {
  const sample = (...points) => {
    const field = createRippleField(340, 240);
    for (const x of points) field.tap(x, 120, 0);
    field.update(500);
    return field.values;
  };
  const left = sample(110), right = sample(230), both = sample(110, 230);
  assert.ok(both.some((height, i) => height > 0.7 && height > Math.max(left[i], right[i])));
  assert.ok(both.some((height, i) => left[i] > 0.2 && right[i] < -0.2 && Math.abs(height) < 0.03));
  assert.ok(both.every((height, i) => Math.abs(height - left[i] - right[i]) < 1e-6));
});

test('rapid taps keep the newest impacts, including at the edge, without unbounded buildup', () => {
  const field = createRippleField(401, 295);
  for (let i = 0; i < 5000; i++) field.tap(60, 80, 0);
  field.tap(400, 294, 100);
  assert.equal(field.update(100), true);
  assert.ok(field.values.every(value => Number.isFinite(value) && Math.abs(value) <= 40));
  assert.ok(field.values.slice(-5).some(value => value > 0));
  assert.equal(field.update(2000), false);
});

test('large displays keep a bounded grid aligned with the tap in screen coordinates', () => {
  const field = createRippleField(3840, 2160);
  assert.ok(field.values.length < 310_000);
  field.tap(3400, 1700, 0);
  field.update(0);
  const peak = field.values.indexOf(field.values.reduce((max, value) => Math.max(max, value), 0));
  const x = (peak % field.columns + 0.5) * field.spacing;
  const y = (Math.floor(peak / field.columns) + 0.5) * field.spacing;
  assert.ok(Math.hypot(x - 3400, y - 1700) < 30);
});

test('reduced motion fades a small stationary ring without spreading it', () => {
  const field = createRippleField(320, 200);
  field.tap(160, 100, 0);
  field.update(0, true);
  const initial = field.values.slice();
  assert.ok(initial.some(value => value > 0));
  field.update(150, true);
  assert.ok(field.values.every((value, i) => Math.abs(value - initial[i] * 0.5) < 1e-6));
  assert.equal(field.update(300, true), false);
});

test('a passing wave pushes outward, opposing currents cancel, and the drift is bounded', () => {
  const field = createRippleField(600, 400);
  field.tap(150, 200, 0);
  field.update(100);
  assert.deepEqual(field.currentAt(240, 200), { x: 0, y: 0 });
  field.update(600);
  assert.ok(field.currentAt(240, 200).x > 0);
  assert.ok(field.currentAt(60, 200).x < 0);
  assert.ok(field.currentAt(150, 290).y > 0);
  field.tap(330, 200, 0);
  field.update(600);
  assert.deepEqual(field.currentAt(240, 200), { x: 0, y: 0 });
  for (let i = 0; i < 100; i++) field.tap(150, 200, 0);
  field.update(600);
  assert.ok(field.currentAt(240, 200).x <= 72.001);
  field.update(1250);
  assert.deepEqual(field.currentAt(240, 200), { x: 0, y: 0 });
});

test('reduced motion ripples create no current', () => {
  const field = createRippleField(320, 640);
  field.tap(100, 200, 0);
  field.update(100, true);
  assert.deepEqual(field.currentAt(120, 200), { x: 0, y: 0 });
});
