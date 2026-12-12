import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReactions, drawReactions } from '../sea-kayak-app/app/lib/reactions.ts';

const boats = [{ id: 'a', x: 60, y: 110 }, { id: 'b', x: 260, y: 100 }];

test('only a quick burst gets a response and the nearest kayaker speaks first', () => {
  const chat = createReactions();
  for (const t of [0, 2000, 4000]) chat.splash(boats, 10, 100, t);
  assert.equal(chat.active(4000).size, 0);
  chat.splash(boats, 210, 100, 4100);
  assert.equal(chat.active(4100).size, 0);
  chat.splash(boats, 210, 100, 4200);
  const lines = chat.active(4500);
  assert.deepEqual([...lines.keys()], ['b']);
  const first = lines.get('b');
  for (let t = 4500; t < 5500; t += 10) chat.splash(boats, 10, 100, t);
  assert.equal(chat.active(5500).get('b'), first);
  assert.equal(lines.size, 1);
  assert.equal(chat.active(7000).size, 0);
  for (const t of [7500, 7700, 7800]) chat.splash(boats, 10, 100, t);
  assert.notEqual(chat.active(8100).get('a').text, first.text);
});

test('both kayakers apologise once per bump, even through continuous contact', () => {
  const chat = createReactions();
  chat.bump('a', 'b', 100);
  const lines = chat.active(450);
  assert.match(lines.get('a').text, /sorry/i);
  assert.ok(lines.get('b').start > lines.get('a').start);
  assert.notEqual(lines.get('a').text, lines.get('b').text);
  chat.bump('c', 'd', 500);
  assert.equal(chat.active(800).size, 4);
  for (let t = 800; t < 4000; t += 30) {
    chat.bump('b', 'a', t);
    chat.active(t);
  }
  assert.equal(chat.active(4000).size, 0);
  chat.bump('a', 'b', 7000);
  assert.equal(chat.active(7300).size, 2);
});

test('a long reply fits beside the controls on a short phone in landscape', () => {
  const draws = [];
  const ctx = new Proxy({
    measureText() { return { width: 81 }; },
    fillText(...args) { draws.push(args); },
  }, { get: (target, name) => target[name] ?? (() => {}) });
  const boat = { id: 'a', x: 63, y: 65, radius: 53, zoom: 1 };
  const lines = new Map([['a', { text: 'I just dried off!', start: 100 }]]);
  const controls = { left: 92, right: 368, top: 85, bottom: 225 };
  drawReactions(ctx, lines, [boat], 400, 460, 310, false, controls);
  assert.equal(draws.length, 1);
  const [, x, y, width] = draws[0];
  assert.ok(x - width / 2 > 0 && x + width / 2 < controls.left);
  assert.ok(y > boat.y && y < 310);
  drawReactions(ctx, lines, [boat], 600, 460, 310, false, controls, 'a');
  assert.equal(draws.length, 1);
});
