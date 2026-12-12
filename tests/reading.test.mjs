import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSeen, baseWeight, pickWeighted, dailyPick, anotherPick, articlesOnWater, keepOnWater } from '../sea-kayak-app/app/lib/reading.ts';
import { getSgtHour, singaporeDay, untilSingaporeMidnight } from '../sea-kayak-app/app/lib/clock.ts';

const now = Date.parse('2026-10-22T04:00:00Z');
const item = (url, published = '') => ({ url, published, title: '', description: '' });

test('seen history rejects arrays, unsafe URLs, future, expired and nonnumeric dates', () => {
  assert.deepEqual(normalizeSeen([now], now), {});
  const valid = 'https://example.test/current';
  assert.deepEqual(normalizeSeen({ [valid]: now - 1, 'https://example.test/future': now + 1, 'https://example.test/expired': now - 7 * 86400000 - 1, 'https://example.test/string': String(now), 'javascript:alert(1)': now, 'https://user:pass@example.test': now, 'https://example.test/nan': NaN }, now), { [valid]: now - 1 });
  const many = Object.fromEntries(Array.from({ length: 5002 }, (_, index) => [`https://example.test/${index}`, now - index]));
  const normalized = normalizeSeen(many, now);
  assert.equal(Object.keys(normalized).length, 5000);
  assert.equal(normalized['https://example.test/5001'], undefined);
});

test('freshness has defined Singapore-offset age boundaries and no future-date boost', () => {
  const weight = hours => baseWeight(item('https://example.test/a', new Date(now - hours * 3600000).toISOString()), now);
  assert.equal(weight(48), 10); assert.equal(weight(48.001), 4);
  assert.equal(weight(168), 4); assert.equal(weight(168.001), 2);
  assert.equal(weight(720), 2); assert.equal(weight(720.001), 1);
  assert.equal(weight(-1), 1);
  assert.equal(baseWeight(item('https://example.test/a', 'invalid'), now), 1);
  assert.equal(baseWeight(item('https://example.test/a', '2026-10-22T12:00:00+08:00'), now), 10);
});

test('zero entropy still skips seen articles; exhaustion falls back to all articles', () => {
  const a = item('https://example.test/a'), b = item('https://example.test/b');
  assert.equal(pickWeighted([a, b], { [a.url]: now }, now, () => 0), b);
  assert.equal(pickWeighted([a, b], { [a.url]: now, [b.url]: now }, now, () => 0), a);
  assert.equal(pickWeighted([a, b], {}, now, () => 0.999999), b);
  assert.throws(() => pickWeighted([], {}, now), /No usable/);
});

test('Singapore time uses the configured zone across UTC dates and DST seasons', () => {
  assert.equal(getSgtHour(new Date('2026-01-01T16:15:00Z')), 0.25);
  assert.equal(getSgtHour(new Date('2026-07-01T04:30:00Z')), 12.5);
  assert.equal(getSgtHour(new Date('2026-10-22T14:00:00Z')), 22);
});

const story = (name, days) => item('https://example.test/' + name, new Date(now - days * 86400000).toISOString());

test('an archive cannot displace the only fresh unread story, even at the seven day boundary', () => {
  const archive = Array.from({ length: 2000 }, (_, i) => story(String(i), 31 + i));
  const fresh = story('week', 7);
  const ad = { ...story('ad', 0), title: ' ADV: Register now' };
  const items = [ad, story('tomorrow', -1), ...archive, fresh, item('https://example.test/legacy')];
  for (const roll of [0, 0.5, 0.999999]) assert.equal(pickWeighted(items, {}, now, () => roll), fresh);
  assert.throws(() => pickWeighted([ad, story('future', -1)], {}, now), /No usable/);
  assert.equal(pickWeighted(items, { [fresh.url]: now }, now, () => 0), archive[0]);
  assert.equal(pickWeighted(items, { [fresh.url]: now }, now, () => 0.999999), archive[7]);
});

test('a daily pick survives opening and snapshot reordering until Singapore midnight', () => {
  const before = Date.parse('2026-10-22T15:59:59.999Z');
  const day = singaporeDay(before);
  assert.equal(untilSingaporeMidnight(before), 1);
  assert.equal(untilSingaporeMidnight(before + 1), 86400000);
  assert.equal(singaporeDay(before + 1), day + 1);
  const items = [story('a', 1), story('b', 2)];
  const first = dailyPick(items, {}, day, null, now);
  const saved = { url: first.url, day };
  const seen = { [first.url]: now };
  assert.equal(dailyPick(items, {}, day, null, now), first);
  assert.equal(dailyPick(items.toReversed(), seen, day, saved, before), first);
  assert.notEqual(dailyPick(items, seen, day + 1, saved, before + 1), first);
  for (const previous of items) {
    const yesterday = { url: previous.url, day: day - 1 };
    assert.notEqual(dailyPick(items, {}, day, yesterday, now), previous);
    assert.equal(dailyPick([previous, story('archive', 60)], {}, day, yesterday, now), previous);
  }
  for (const url of ['javascript:alert(1)', 'https://missing.test/article']) {
    assert.equal(dailyPick(items, {}, day, { day, url }, now), first);
  }
});

test('a newly advertised course yields to recent news and stays available for browsing', () => {
  const training = { ...story('course', 0), title: '26 Feb 2027: Legal training, SAL (6.5 public CPD points TBC)' };
  const news = story('decision', 3);
  const items = [training, news];
  assert.equal(pickWeighted(items, {}, now, () => 0), news);
  assert.equal(dailyPick(items, {}, singaporeDay(now), null, now), news);
  assert.equal(anotherPick(items, {}, new Set([news.url]), news.url, now), training);
  assert.equal(pickWeighted([{ ...news, title: 'Changes to CPD points for solicitors' }, training], {}, now, () => 0.99).url, news.url);
});

test('another pick skips previews without counting them as opened and handles a tiny feed', () => {
  const [a,b,c] = [story('a', 1), story('b', 1), story('c', 1)];
  const seen = {};
  const previewed = new Set([a.url, b.url]);
  assert.equal(anotherPick([a,b,c], seen, previewed, b.url, now), c);
  assert.equal(anotherPick([a,b], seen, previewed, b.url, now), a);
  assert.equal(anotherPick([a], seen, previewed, a.url, now), null);
  assert.equal(anotherPick([a,b,c], { [c.url]: now }, previewed, b.url, now), a);
  assert.deepEqual(seen, {});
});

test('new readers get distinct story kayaks, and returning readers can revisit their recent links', () => {
  const items = Array.from({ length: 12 }, (_, i) => story(String(i), 1));
  const first = articlesOnWater(items, items[0], {}, now);
  assert.equal(new Set(first).size, 5);
  assert.equal(first[0], items[0]);
  const history = normalizeSeen(Object.fromEntries(items.slice(6).map((article, i) => [article.url, now - i])), now);
  const returning = articlesOnWater(items, items[0], history, now);
  assert.equal(returning[2], items[6]);
  assert.equal(returning.length, 8);
  assert.equal(new Set(returning).size, returning.length);
  assert.deepEqual(articlesOnWater([items[0]], items[0], history, now), [items[0]]);
});

test('a visiting kayak keeps its place when a small screen returns to the controls', () => {
  const stories = Array.from({ length: 6 }, (_, i) => story(String(i), 1));
  const visiting = stories[5];
  const reordered = keepOnWater(stories, visiting, 4);
  assert.deepEqual(reordered.slice(0, 4), [...stories.slice(0, 3), visiting]);
  assert.equal(reordered[5], stories[3]);
  assert.equal(stories[5], visiting);
  assert.equal(keepOnWater(reordered, null, 4), reordered);
  assert.equal(keepOnWater(reordered, visiting, 4), reordered);
  assert.equal(keepOnWater(stories, visiting, 8), stories);
});
