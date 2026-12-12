import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { normalizeRouteData, getSource, getSourceLabel, previewCopy } from '../sea-kayak-app/app/lib/sources.ts';

test('route ingestion tolerates malformed values and accepts only usable HTTP(S) articles', () => {
  const valid = { url: 'https://example.test/news', title: 'Synthetic news', description: 'Literal <script> text', published: '', citation: '' };
  const legacy = { url: 'https://example.test/old', title: '', description: '', published: '', citation: '' };
  const result = normalizeRouteData([null, 12, {}, { url: 'javascript:alert(1)' }, { url: 'data:text/html,unsafe' }, { url: 'https://example.test/bad', title: {} }, valid, legacy.url]);
  assert.deepEqual(result, [valid, legacy]);
});

test('route duplicates differing only by fragment are shown once without changing the first link', () => {
  const result = normalizeRouteData(['https://example.test/news#one', 'https://example.test/news#two']);
  assert.equal(result.length, 1);
  assert.equal(result[0].url, 'https://example.test/news#one');
});

test('source attribution requires a hostname boundary', () => {
  assert.equal(getSource('https://notlexology.com/news'), '');
  assert.equal(getSource('https://evillawgazette.com.sg/news'), '');
  assert.equal(getSource('https://lexology.com/news'), 'Lexology');
  assert.equal(getSource('https://www.lawgazette.com.sg/news'), 'Law Gazette');
});

test('new legal sources have labels without matching lookalike hosts', () => {
  for (const [host, label] of [
    ['smulexicon.com', 'SMU Lexicon'],
    ['www.elitigation.sg', 'SG Courts'],
    ['www.judiciary.gov.sg', 'SG Courts'],
    ['www.pdpc.gov.sg', 'PDPC'],
    ['www.ccs.gov.sg', 'CCS'],
    ['www.cccs.gov.sg', 'CCS'],
    ['www.mas.gov.sg', 'MAS'],
    ['www.ipos.gov.sg', 'IPOS'],
    ['www.parliament.gov.sg', 'Parliament'],
  ]) {
    assert.equal(getSource(`https://${host}/article`), label);
    assert.equal(getSource(`https://${host}.example.test/article`), '');
  }
});

test('official decisions and bills replace copies in either order, while commentary stays distinct', () => {
  const citation = '[2026] SGIPOS 17';
  const copy = { url: 'http://www.singaporelawwatch.sg/Portals/0/Docs/Judgments/2026/a.pdf', title: 'A v B ' + citation };
  const ipos = { url: 'https://www.ipos.gov.sg/ip/legal-decision-list/2026-sgipos-17/', title: copy.title, citation };
  const note = { url: 'https://www.singaporelawwatch.sg/Commentaries/first', title: 'Why A v B matters', citation };
  const sso = { url: 'https://sso.agc.gov.sg//Bills-Supp/27-2026/Published/20261103', title: 'Fisheries Bill' };
  const bill = { url: 'https://www.parliament.gov.sg/api/media/abc/fisheries.pdf', title: sso.title, citation: 'Bill No. 27/2026' };
  const records = [copy, { ...copy, url: copy.url.replace('http:', 'https:') }, ipos, note, sso, bill];
  for (const items of [records, records.toReversed()]) {
    assert.deepEqual(normalizeRouteData(items).map(i => i.url).sort(), [ipos.url, note.url, bill.url].sort());
  }
  assert.equal(normalizeRouteData([copy])[0].citation, citation);
});

test('preview copy removes redundant summaries and prints a decision citation once', () => {
  assert.deepEqual(previewCopy({ title: 'A v B [2026] SGHC 5', description: 'A v B', citation: '[2026] SGHC 5' }),
    { title: 'A v B', description: '', citation: '[2026] SGHC 5' });
  assert.equal(previewCopy({ title: 'An   update', description: 'AN UPDATE ' }).description, '');
  assert.equal(previewCopy({ title: 'An update', description: 'A useful summary.' }).description, 'A useful summary.');
});

test('protocol copies, syndicated commentary and moved newsroom articles each get one kayak', () => {
  const title = 'A guide to the proposed changes to corporate governance in Singapore';
  const pdf = { title, url: 'https://www.singaporelawwatch.sg/Portals/0/Commentaries/Firm/update.pdf', description: 'An overview.' };
  const notice = { url: 'https://www.singaporelawwatch.sg/Portals/0/Notices/a.pdf', title: 'Notice 1' };
  const original = { title, url: 'https://www.mlaw.gov.sg/newsroom/news/remarks/' };
  const records = [
    { ...pdf, url: 'https://www.lexology.com/library/detail.aspx?g=abc' },
    { ...pdf, url: pdf.url.replace('https:', 'http:'), description: '' },
    { ...notice, url: notice.url.replace('https:', 'http:') },
    { ...original, url: 'https://www.mlaw.gov.sg/old-remarks/' },
    pdf, notice, original,
  ];
  for (const items of [records, records.toReversed()]) {
    const normalized = normalizeRouteData(items);
    assert.deepEqual(normalized.map(i => i.url).sort(), [pdf.url, notice.url, original.url].sort());
    assert.equal(normalized.find(i => i.url === pdf.url).description, pdf.description);
    assert.ok(normalized.every(i => i.citation === ''));
  }
  const regulation = 'https://sso.agc.gov.sg/SL-Supp/';
  assert.equal(normalizeRouteData(['S702', 'S754'].map(id => ({ url: regulation + id, title }))).length, 2);
});

test('every article has a banner, including annual reviews, advertisements and shortened links', () => {
  assert.equal(getSourceLabel('https://shorturl.at/abc', '[SAL Ann Rev]: Conflict of Laws'), 'SAL Annual Review');
  assert.equal(getSourceLabel('https://tinyurl.com/abc', 'ADV: Make your CPD hours count'), 'Advertisement');
  assert.equal(getSourceLabel('https://shorturl.at/abc', 'Unrecognised title'), 'Linked source');
  assert.equal(getSourceLabel('https://new-publisher.example/news', 'News'), 'new-publisher.example');
  assert.equal(getSourceLabel('invalid', ''), 'Legal source');
});

test('every article in the checked-in snapshot has a source banner', async () => {
  const items = normalizeRouteData(JSON.parse(await readFile(new URL('../data/routes.json', import.meta.url), 'utf8')));
  assert.ok(items.length > 0);
  for (const item of items) assert.ok(getSourceLabel(item.url, item.title).trim(), item.url);
});
