import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { parseFeedResponse } from "../../src/superfeed.ts";
import { parseDocument } from "../../src/unstructured.ts";
import { cleanDescription, extractCitation, normalizeItems, removeDuplicates, urlIdentity } from "../../src/items.ts";
import { listingDate } from "../../src/legal_sources.ts";
import { RetryableError, TerminalError } from "../../src/retry.ts";
import { RSS_URL_ARRAY, UNSTRUCT_URL_ARRAY } from "../../src/config.ts";
import type { NewsItem } from "../../src/types.ts";

const fixtures = JSON.parse(await readFile(new URL("./python-parity.json", import.meta.url), "utf8")) as {
  parser: string; body: string; url: string; final_url: string; headers: Record<string, string>; expected?: NewsItem[]; error?: string;
}[];
for (const [index, fixture] of fixtures.entries()) {
  test(`Python parity ${index + 1}: ${fixture.parser} ${fixture.url} ${fixture.error ?? "success"}`, () => {
    const parse = () => (fixture.parser === "rss" ? parseFeedResponse : parseDocument)(
      { content: Buffer.from(fixture.body), url: fixture.final_url, headers: fixture.headers }, fixture.url);
    if (fixture.error) assert.throws(parse, fixture.error === "TerminalError" ? TerminalError : RetryableError);
    else assert.deepEqual(parse(), fixture.expected);
  });
}

const response = (body: string, url = "https://example.test/deep/feed.xml") => ({ content: Buffer.from(body), url, headers: { "content-type": "application/rss+xml" } });

test("normalization rejects corrupt records before deduplication and keeps first fragment", () => {
  const valid = { url: "https://example.test/news#first", title: "Valid", description: "", published: "", citation: "" };
  assert.deepEqual(normalizeItems([null, [], {}, { ...valid, title: {} }, valid, { ...valid, url: "https://example.test/news#second" }]), [valid]);
  assert.deepEqual(removeDuplicates([null, {}, { url: [] }, valid, valid]), [valid]);
  assert.deepEqual(normalizeItems(["https://example.test/legacy"]), [{ ...valid, url: "https://example.test/legacy", title: "" }]);
  for (const invalid of ["file:///etc/passwd", "javascript:alert(1)", "https://user:secret@example.test", "https://bad host.test/news", "https://example.test:bad", "https://example.test/\u0000", "https://example.test/a b"]) assert.equal(urlIdentity(invalid), null);
  assert.equal(urlIdentity(" HTTPS://EXAMPLE.TEST?x=1#part "), "https://example.test/?x=1");
});

test("descriptions preserve Unicode, remove scripts and bound Unicode codepoints", () => {
  assert.equal(cleanDescription("<p>新加坡法院裁定：保障个人资料。</p><script>secret</script>"), "新加坡法院裁定：保障个人资料。");
  assert.equal(cleanDescription("<p>… -- ...</p>"), "");
  assert.equal(Array.from(cleanDescription("法院".repeat(150))).length, 200);
  assert.equal(extractCitation("https://example.test/%5B2026%5D%20SGHC%20(A)%205"), "[2026] SGHC (A) 5");
});

test("RSS resolves redirected relative links, strips HTML, and keeps Singapore publication offsets", () => {
  const feed = response(`<rss version="2.0"><channel><item><title>Legal news</title><link>../news/a</link><description><![CDATA[<p>新加坡法律消息。</p><script>secret</script>]]></description><pubDate>Thu, 22 Oct 2026 00:15:00 +0800</pubDate></item></channel></rss>`);
  assert.deepEqual(parseFeedResponse(feed, "https://old.test/feed"), [{ url: "https://example.test/news/a", title: "Legal news", description: "新加坡法律消息。", published: "2026-10-21T16:15:00+00:00", citation: "" }]);
});

test("Atom alternate links, namespaces, xml:base, XHTML summaries and updated dates", () => {
  const feed = response(`<feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://example.test/news/"><entry xml:base="court/"><title>Judgment</title><link rel="self" href="self.xml"/><link rel="alternate" href="case"/><summary type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><p>Legal news</p></div></summary><updated>2026-10-22T00:15:00+08:00</updated></entry></feed>`);
  const item = parseFeedResponse(feed, feed.url)[0];
  assert.equal(item.url, "https://example.test/news/court/case");
  assert.equal(item.description, "Legal news");
  assert.equal(item.published, "2026-10-21T16:15:00+00:00");
});

test("RSS 1.0 namespace and Dublin Core dates are supported", () => {
  const feed = response(`<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"><item><title>News</title><link>https://example.test/news</link><dc:date>2026-10-22</dc:date></item></rdf:RDF>`);
  assert.equal(parseFeedResponse(feed, feed.url)[0].published, "2026-10-22T00:00:00+00:00");
});

test("HTML keeps article links and excludes forms, hidden content and page chrome", () => {
  const feed = response(`<html><nav><a href="/privacy">Privacy</a></nav><main><a href="/news/a#part">A news</a><a href="/event">Legal event</a><form><a href="/account">Private</a></form><div hidden><a href="/hidden">Hidden</a></div><script>secret</script></main><footer><a href="/contact">Contact</a></footer></html>`);
  assert.deepEqual(parseDocument(feed, feed.url).map(item => item.url), ["https://example.test/news/a#part", "https://example.test/event"]);
});

test("malformed XML, error pages, entity expansion and excessive entries are rejected", () => {
  for (const body of ["<rss><channel>", "<html><h1>Maintenance</h1></html>", '<!DOCTYPE rss [<!ENTITY secret SYSTEM "file:///etc/passwd">]><rss><channel><item><title>&secret;</title></item></channel></rss>']) {
    const feed = response(body);
    assert.throws(() => parseFeedResponse(feed, feed.url), RetryableError);
  }
  const feed = response(`<rss><channel>${"<item/>".repeat(5001)}</channel></rss>`);
  assert.throws(() => parseFeedResponse(feed, feed.url), TerminalError);
});

test("downloaded bytes spelling a filename never open that file", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sea-kayak-parser-"));
  try {
    const path = join(dir, "private.xml");
    await writeFile(path, '<rss><channel><item><title>Secret</title><link>https://example.test/private</link></item></channel></rss>');
    const feed = response(path);
    assert.throws(() => parseFeedResponse(feed, feed.url), RetryableError);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("official publication dates reject malformed and impossible dates", () => {
  assert.equal(listingDate("3 August 2026"), "2026-08-02T16:00:00+00:00");
  for (const value of [null, "31 Feb 2026", "2026-10-30", "30 Wrong 2026"]) assert.throws(() => listingDate(value), RetryableError);
});

test("recognises the tribunal citations used by SG Courts and Singapore Law Watch", () => {
  assert.equal(extractCitation("[2026] SGSCT 31 |"), "[2026] SGSCT 31");
  assert.equal(extractCitation("[2026]%20SGITBR%204.pdf"), "[2026] SGITBR 4");
});

const minlaw = "https://www.mlaw.gov.sg/newsroom/news/";
const mas = "https://www.mas.gov.sg/regulation/enforcement/enforcement-actions";
const ipos = "https://www.ipos.gov.sg/manage-ip/resolveip-disputes-overview/legal-decisions/legal-decision-list/";
const parliament = "https://www.parliament.gov.sg/parliamentary-business/bills-introduced";

test("court previews keep each judgment's own catchwords without copying search links", () => {
  const court = "https://www.elitigation.sg/gd";
  const card = (number: number) => `<div class="gd-card-body"><a href="/gd/s/2026_SGHC_${number}">A v B</a>
    <a class="citation-num-link">[2026] SGHC ${number}</a><a class="decision-date-link">Decision Date: 11 Dec 2026</a></div>`;
  const page = `<div class="gd-catchword-container"><a class="gd-cw">[Trusts — Express trusts]</a>
    <a class="gd-cw">[Contract — Remedies]</a><a>Search</a></div>${card(2)}${card(1)}`;
  const items = parseDocument(response(page, court), court);
  assert.deepEqual(items.map(i => i.description), ["Trusts — Express trusts · Contract — Remedies", ""]);
});

test("MAS reads dated action rows and ignores navigation, foreign links and duplicates", () => {
  const row = (link: string) => `<tr><td>04 December 2026</td><td>Example Pte Ltd</td><td>Prohibition Order</td>
    <td><a href="${link}">A <b>joint</b> statement</a></td></tr>`;
  const href = "/regulation/enforcement/enforcement-actions/2026/action";
  const page = `<main><table><tbody>${row(href)}${row(href)}${row("/statistics")}${row("https://other.test" + href)}</tbody></table></main>`;
  assert.deepEqual(parseDocument(response(page, mas), mas), [{
    url: mas + "/2026/action", title: "A joint statement", description: "Prohibition Order · Example Pte Ltd",
    published: "2026-12-03T16:00:00+00:00", citation: "",
  }]);
});

test("MinLaw takes the dated newsroom cards, not navigation or category links", () => {
  const page = `<main><a href="/newsroom/news/remarks-on-law/"><p>28 November 2026</p><div><p>28 November 2026</p>
    <h2>Special Remarks</h2><p>The Rule of Law</p><div><span>Speeches</span></div></div></a>
    <a href="/newsroom/"><h2>Newsroom</h2></a><a href="/newsroom/news/page/2/"><h2>Next page</h2></a></main>`;
  assert.deepEqual(parseDocument(response(page, minlaw), minlaw), [{
    url: minlaw + "remarks-on-law/", title: "Special Remarks", description: "The Rule of Law",
    published: "2026-11-27T16:00:00+00:00", citation: "",
  }]);
});

test("IPOS extracts the case title, date, grounds and decision citation from a listing card", () => {
  const page = `<main><a href="${ipos}2026-sgipos-17/"><p>4 December 2026</p><div><p>4 December 2026</p>
    <h2><span>A v B [2026] SGIPOS 17</span></h2><div><p>Grounds (Trade Mark)</p><div><p>Section 8</p></div></div></div></a>
    <a href="${ipos}page/2/"><h2>Older decisions</h2></a></main>`;
  assert.deepEqual(parseDocument(response(page, ipos), ipos), [{
    url: ipos + "2026-sgipos-17/", title: "A v B [2026] SGIPOS 17", description: "Grounds (Trade Mark)",
    published: "2026-12-03T16:00:00+00:00", citation: "[2026] SGIPOS 17",
  }]);
});

test("Parliament uses the introduction date, bill number and original PDF", () => {
  const page = `<div class="indv-bill"><div class="bill-title"><a href="/api/media/abc/fisheries.pdf">
    <span>Fisheries (Amendment) Bill (PDF, 256.93 KB)</span></a><div class="bill-no"><b>Bill No:</b> 27/2026</div></div>
    <div><div><b>Date Introduced:</b><br>03.11.2026</div><div><b>Date Passed:</b>04.11.2026</div></div></div>`;
  assert.deepEqual(parseDocument(response(page, parliament), parliament), [{
    url: "https://www.parliament.gov.sg/api/media/abc/fisheries.pdf", title: "Fisheries (Amendment) Bill",
    description: "", published: "2026-11-02T16:00:00+00:00", citation: "Bill No. 27/2026",
  }]);
  assert.throws(() => parseDocument(response(page.replace("03.11.2026", "31.02.2026")), parliament), RetryableError);
});

test("missing primary listings fail instead of publishing page navigation", () => {
  for (const url of [minlaw, mas, ipos, parliament]) {
    const page = '<main><a href="/home">Home</a><a href="/sign-in">Sign in</a></main>';
    assert.throws(() => parseDocument(response(page, url), url), RetryableError);
  }
});

test("the 39 sources include the MinLaw newsroom and three new primary listings", () => {
  assert.equal(RSS_URL_ARRAY.length, 16);
  assert.equal(UNSTRUCT_URL_ARRAY.length, 23);
  assert.deepEqual(UNSTRUCT_URL_ARRAY.slice(-4), [minlaw, mas, ipos, parliament]);
  assert.ok(RSS_URL_ARRAY.includes("https://smulexicon.com/feed/"));
  assert.ok(RSS_URL_ARRAY.includes("https://sso.agc.gov.sg/What's-New/New-Legislation/RSS"));
  assert.ok(!RSS_URL_ARRAY.some(url => url.includes("Notices.xml")));
});
