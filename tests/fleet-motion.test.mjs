import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFleet } from '../sea-kayak-app/app/lib/kayaks.ts';
import { createRippleField } from '../sea-kayak-app/app/lib/ripples.ts';
import { approach, arrangeFleet, createFleetBodies, fleetLayout, getFleetClipBottom, resizeFleetBodies, stepFleet } from '../sea-kayak-app/app/lib/fleet-motion.ts';

const fleet = createFleet(Array.from({ length: 80 }, (_, index) => `https://example.test/${index}`));
const body = (id, x, y, vx = 0, vy = 0) => ({ id, x, y, vx, vy, radius: 35 });

function assertClear(bodies, width, height) {
  for (let i = 0; i < bodies.length; i++) {
    const a = bodies[i];
    assert.ok([a.x, a.y, a.vx, a.vy, a.radius].every(Number.isFinite));
    assert.ok(a.x - a.radius >= 0 && a.x + a.radius <= width);
    assert.ok(a.y + a.radius <= height);
    for (let j = 0; j < i; j++) {
      const b = bodies[j];
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.radius + b.radius + 8 - 1e-7, `${a.id} overlaps ${b.id}`);
    }

  }
}

test('approaching kayaks separate and rebound, while departing kayaks keep their velocity', () => {
  const approaching = [body('a', 200, 200, 4), body('b', 270, 200, -4)];
  stepFleet(approaching, 1 / 60, 800, 600);
  assertClear(approaching, 800, 600);
  assert.ok(approaching[0].vx < 0 && approaching[1].vx > 0);
  const departing = [body('a', 200, 200, -4), body('b', 270, 200, 4)];
  stepFleet(departing, 1 / 60, 800, 600);
  assertClear(departing, 800, 600);
  assert.equal(departing[0].vx, -4);
  assert.equal(departing[1].vx, 4);
});

test('walls reflect drifting kayaks back into the water', () => {
  const bodies = [body('left', 0, 100, -4), body('right', 800, 100, 4), body('bottom', 400, 600, 0, 4)];
  stepFleet(bodies, 1 / 60, 800, 600);
  assertClear(bodies, 800, 600);
  assert.ok(bodies[0].vx > 0 && bodies[1].vx < 0 && bodies[2].vy < 0);
});

test('crowded fleets remain separated at portrait, landscape, and desktop sizes', () => {
  for (const [width, height] of [[280, 653], [320, 568], [390, 844], [844, 390], [768, 1024], [1280, 900]]) {
    const bodies = createFleetBodies(fleet, width, height);
    for (let frame = 0; frame < 180; frame++) {
      stepFleet(bodies, frame === 90 ? 20 : 1 / 30, width, height);
      assertClear(bodies, width, height);
    }
  }
});

test('coincident spawns, resize squeezes, and paused motion still resolve overlaps', () => {
  const bodies = createFleetBodies(fleet, 1280, 900);
  for (const b of bodies) { b.x = 160; b.y = 100; }
  stepFleet(bodies, 0, 320, 568);
  assertClear(bodies, 320, 568);
  const resized = createFleetBodies(fleet, 280, 320, bodies);
  stepFleet(resized, 0, 280, 320);
  assertClear(resized, 280, 320);
  assert.ok(resized.some(b => b.y < 0), 'excess boats use open water above the viewport');
});

test('adding an article retains existing kayak positions and velocities', () => {
  const initial = createFleetBodies(fleet.slice(0, 2), 1280, 900);
  stepFleet(initial, 0.05, 1280, 900);
  const added = createFleetBodies(fleet.slice(0, 3), 1280, 900, initial);
  assert.deepEqual(added.slice(0, 2), initial);
});

test('text and shoreline set a visual mask without moving the fleet', () => {
  assert.equal(getFleetClipBottom(900), 900);
  assert.equal(getFleetClipBottom(900, 1800, 1400), 900);
  assert.equal(getFleetClipBottom(900, 700, 800), 688);
  assert.equal(getFleetClipBottom(900, 700, 300), 280);
  assert.equal(getFleetClipBottom(900, 700, -20), 0);
  const bodies = createFleetBodies(fleet, 390, 844);
  const original = structuredClone(bodies);
  for (let scroll = 0; scroll < 844; scroll += 8) {
    getFleetClipBottom(844, 1400 - scroll, 1057 - scroll);
    stepFleet(bodies, 0, 390, 844);
    assert.deepEqual(bodies, original);
  }
});

test('resizing retains relative positions instead of reseeding existing boats', () => {
  const bodies = createFleetBodies(fleet.slice(0, 8), 1280, 900);
  stepFleet(bodies, 0.05, 1280, 900);
  const original = structuredClone(bodies);
  resizeFleetBodies(bodies, 0.8, 0.9);
  const resized = createFleetBodies(fleet.slice(0, 8), 1024, 810, bodies);
  for (let i = 0; i < bodies.length; i++) {
    assert.equal(resized[i].x, original[i].x * 0.8);
    assert.equal(resized[i].y, original[i].y * 0.9);
    assert.equal(resized[i].vx, original[i].vx);
    assert.equal(resized[i].vy, original[i].vy);
  }
});

test('admitting an overlapping new boat leaves existing boats in place', () => {
  const existing = createFleetBodies(fleet.slice(0, 1), 1280, 900);
  existing[0].x = fleet[1].x * 1280;
  existing[0].y = fleet[1].y * 900;
  const original = structuredClone(existing[0]);
  const added = createFleetBodies(fleet.slice(0, 2), 1280, 900, existing);
  stepFleet(added, 0, 1280, 900);
  assert.deepEqual(added[0], original);
  assertClear(added, 1280, 900);
});

test('ordinary drift and collisions do not relocate boats across the scene', () => {
  for (const [width, height] of [[320, 568], [390, 844], [844, 390], [1280, 900]]) {
    const bodies = createFleetBodies(fleet, width, height);
    for (let frame = 0; frame < 1000; frame++) {
      const previous = bodies.map(b => ({ x: b.x, y: b.y }));
      stepFleet(bodies, 1 / 30, width, height);
      assertClear(bodies, width, height);
      bodies.forEach((b, i) => assert.ok(Math.hypot(b.x - previous[i].x, b.y - previous[i].y) < 2, `Boat ${i} jumped on frame ${frame} at width ${width}`));
    }
  }
});

test('story kayaks cruise bow-first with varying effort, and a focused kayak holds still', () => {
  const lineup = arrangeFleet(fleet.slice(0, 4), false);
  const bodies = createFleetBodies(lineup, 1200, 800);
  const held = structuredClone(bodies[0]);
  const effort = new Set();
  for (let frame = 0; frame < 360; frame++) {
    stepFleet(bodies, 1 / 60, 1200, 800, { fleet: lineup, time: frame / 60, trip: null, held: held.id });
    assert.deepEqual(bodies[0], held);
    for (const boat of bodies.slice(1)) {
      assert.ok(Math.abs(boat.vx * Math.cos(boat.heading) + boat.vy * Math.sin(boat.heading)) < 1e-6);
      assert.ok(boat.vx * Math.sin(boat.heading) - boat.vy * Math.cos(boat.heading) >= 0);
      effort.add(Math.round(boat.effort * 10));
    }
  }
  assert.ok(effort.size > 3);
});

test('dismissing the preview sends the speaker back toward its place in the fleet', () => {
  for (const [width, height, limit] of [[390, 844, 4], [568, 320, 4], [1280, 800, 8]]) {
    const layout = fleetLayout(width, height);
    assert.equal(layout.limit, limit);
    const lineup = arrangeFleet(fleet.slice(0, limit), layout.landscape);
    const boats = createFleetBodies(lineup, width, height);
    const boat = boats[0], home = { x: boat.x, y: boat.y };
    const trip = approach(boat, { x: width / 2, y: height / 2, vertical: layout.landscape });
    trip.elapsed = trip.duration;
    stepFleet(boats, 0, width, height, { fleet: lineup, trip, time: 0 });
    const distance = () => Math.hypot(boat.x - home.x, boat.y - home.y);
    const atBubble = distance();
    for (let frame = 1; frame <= 90; frame++) {
      stepFleet(boats, 1 / 60, width, height, { fleet: lineup, trip: null, time: frame / 60 });
    }
    assert.ok(distance() < atBubble);
    assert.equal(boat.zoom, 1);
  }
});

test('only free kayaks drift when a wave reaches them', () => {
  const lineup = arrangeFleet(fleet.slice(0, 1), false);
  const [calm] = createFleetBodies(lineup, 520, 480);
  const drifting = structuredClone(calm), held = structuredClone(calm);
  const speaker = structuredClone(calm);
  const field = createRippleField(520, 480);
  const trip = approach(speaker, { x: calm.x, y: calm.y });
  trip.elapsed = trip.duration;
  field.tap(calm.x - 80, calm.y, 0);
  for (let i = 0; i < 60; i++) {
    field.update(i * 1000 / 60);
    const nav = { fleet: lineup, time: i / 60, trip: null };
    stepFleet([calm], 1 / 60, 520, 480, nav);
    const water = { ...nav, currentAt: field.currentAt };
    stepFleet([drifting], 1 / 60, 520, 480, water);
    stepFleet([held], 1 / 60, 520, 480, { ...water, held: held.id });
    stepFleet([speaker], 1 / 60, 520, 480, { ...water, trip });
    if (i === 6) assert.deepEqual(drifting, calm);
  }
  assert.ok(drifting.x > calm.x + 3);
  assert.equal(held.x, trip.destination.x);
  assert.equal(speaker.x, trip.destination.x);
});

test('a travelling kayak reports one impact at contact, not at the wider placement margin', () => {
  const lineup = arrangeFleet(fleet.slice(0, 2), false);
  const boats = createFleetBodies(lineup, 800, 600);
  const [a, b] = boats;
  Object.assign(a, { x: 320, y: 240, heading: Math.PI / 2 });
  Object.assign(b, { x: 320 + a.radius + b.radius, y: 240, heading: -Math.PI / 2 });
  const bumps = [];
  const nav = { fleet: lineup, time: 0, held: b.id, trip: null, currentAt: () => ({ x: 65, y: 0 }),
    onBump: (...ids) => bumps.push(ids) };
  stepFleet(boats, 1 / 60, 800, 600, nav);
  assert.deepEqual(bumps, []);
  b.x = a.x + 45;
  stepFleet(boats, 1 / 60, 800, 600, nav);
  assert.deepEqual(bumps, [[a.id, b.id]]);
  assert.ok(b.x - a.x > 45);
  b.x = a.x + 45;
  stepFleet(boats, 0, 800, 600, nav);
  assert.equal(bumps.length, 1);
});

test('every article can paddle to its bubble, stop, and follow the tail through rotation', () => {
  for (const [width, height] of [[320,568], [390,844], [568,320], [1280,800]]) {
    const vertical = height < 480;
    const lineup = arrangeFleet(fleet.slice(0, 4), vertical);
    for (let index = 0; index < lineup.length; index++) {
      const boats = createFleetBodies(lineup, width, height);
      const boat = boats[index];
      const trip = approach(boat, { x: vertical ? 84 : width / 2, y: vertical ? height / 2 : height * 0.3, vertical });
      const navigation = { fleet: lineup, trip, time: 0 };
      const initial = { x: boat.x, y: boat.y };
      for (let frame = 0; frame < 100; frame++) {
        navigation.time = frame / 60;
        stepFleet(boats, 1 / 60, width, height, navigation);
        if (frame === 15) {
          assert.equal(trip.arrived, false);
          assert.ok(Math.hypot(boat.x - initial.x, boat.y - initial.y) > 0);
          assert.ok(boat.effort > 0);
        }
      }
      assert.equal(trip.arrived, true);
      assert.equal(boat.id, lineup[index].id);
      assert.equal(boat.x, trip.destination.x);
      assert.equal(boat.y, trip.destination.y);
      assert.ok(Math.abs((vertical ? Math.sin : Math.cos)(boat.heading)) < 1e-6);
      trip.destination = { x: width / 2, y: 122, vertical: !vertical };
      stepFleet(boats, 0, width, height, navigation);
      assert.equal(boat.x, width / 2);
      assert.equal(boat.y, 122);
      assert.equal(boat.zoom, 1.45);
      navigation.trip = null;
      stepFleet(boats, 1 / 60, width, height, navigation);
      assert.ok(boat.zoom < 1.45 && boat.zoom > 1.4);
      for (let i = 0; i < 60; i++) stepFleet(boats, 1 / 60, width, height, navigation);
      assert.equal(boat.zoom, 1);
    }
  }
});

test('reduced motion places the speaker immediately and skips subsequent motion', () => {
  const lineup = arrangeFleet(fleet.slice(0, 3), false);
  const boats = createFleetBodies(lineup, 390, 844);
  const trip = approach(boats[0], { x: 195, y: 280 });
  trip.elapsed = trip.duration;
  const navigation = { fleet: lineup, time: 0, trip };
  stepFleet(boats, 0, 390, 844, navigation);
  assert.equal(trip.arrived, true);
  assert.equal(boats[0].x, 195);
  assert.equal(boats[0].y, 280);
  const still = structuredClone(boats);
  stepFleet(boats, 0, 390, 844, navigation);
  assert.deepEqual(boats, still);
});
