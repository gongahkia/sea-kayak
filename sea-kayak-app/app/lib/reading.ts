import type { RouteItem } from "./sources"

export type SeenMap = Record<string, number>
const WEEK = 7 * 86_400_000

export function normalizeSeen(value: unknown, now = Date.now()): SeenMap {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {}
  const entries = Object.entries(value).filter(([url, timestamp]) => {
    if (typeof timestamp !== "number" || !Number.isFinite(timestamp) || timestamp > now || timestamp < now - WEEK) return false
    try {
      const parsed = new URL(url)
      return ["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password
    } catch { return false }
  }).sort((a, b) => b[1] - a[1]).slice(0, 5000)
  return Object.fromEntries(entries)
}

export function baseWeight(item: RouteItem, now = Date.now()): number {
  const published = item.published ? Date.parse(item.published) : NaN
  if (!Number.isFinite(published)) return 1
  const age = (now - published) / 3_600_000
  if (age < 0) return 1
  return age <= 48 ? 10 : age <= 168 ? 4 : age <= 720 ? 2 : 1
}

export function editorialItems(items: RouteItem[], now = Date.now()) {
  return items.filter(item => !/^\s*ADV:/i.test(item.title) && !(Date.parse(item.published || "") > now))
}

export function pickWeighted(items: RouteItem[], seen: SeenMap = {}, now = Date.now(), random = Math.random, previous?: string): RouteItem {
  const available = editorialItems(items, now)
  if (!available.length) throw new Error("No usable news links")
  const unseen = available.filter(item => !seen[item.url])
  const candidates = unseen.length ? unseen : available
  // A large archive must not outweigh this week's news. If a feed goes stale,
  // fall back to the latest week we actually have, then to undated links.
  const dates = candidates.map(item => Date.parse(item.published || ""))
  const newest = dates.reduce((latest, date) => date > latest ? date : latest, -Infinity)
  const since = newest >= now - WEEK ? now - WEEK : newest - WEEK
  const recent = Number.isFinite(newest) ? candidates.filter((_, i) => dates[i] >= since) : candidates
  // A course listing can be newly published months before the event.
  const news = recent.filter(item => !/\(\d+(?:\.\d+)? public CPD points?\b/i.test(item.title))
  const choices = news.length ? news : recent
  const pool = previous && choices.length > 1 ? choices.filter(item => item.url !== previous) : choices
  const weights = pool.map(item => baseWeight(item, now))
  let remaining = random() * weights.reduce((a, b) => a + b, 0)
  for (let index = 0; index < pool.length; index++) {
    if (remaining < weights[index]) return pool[index]
    remaining -= weights[index]
  }
  return pool[pool.length - 1]
}

export function dailyPick(items: RouteItem[], seen: SeenMap, day: number, saved: unknown, now = Date.now()) {
  let yesterday: string | undefined
  if (saved && typeof saved === "object" && "day" in saved && "url" in saved && typeof saved.url === "string") {
    if (saved.day === day) {
      const previous = items.find(item => item.url === saved.url)
      if (previous && editorialItems([previous], now).length) return previous
    } else if (saved.day === day - 1) yesterday = saved.url
  }
  // A deterministic draw also works when the browser blocks local storage.
  const roll = (Math.imul(day, 0x9e3779b1) >>> 0) / 2 ** 32
  return pickWeighted(items, seen, now, () => roll, yesterday)
}

export function anotherPick(items: RouteItem[], seen: SeenMap, previewed: Set<string>, current: string, now = Date.now()) {
  const others = items.filter(item => item.url !== current)
  if (!others.length) return null
  const unread = others.filter(item => !seen[item.url])
  const candidates = unread.length ? unread : others
  const remaining = candidates.filter(item => !previewed.has(item.url))
  return pickWeighted(remaining.length ? remaining : candidates, {}, now)
}

// A visiting boat takes the last visible spot and keeps it as it paddles back.
export function keepOnWater(stories: RouteItem[], selected: RouteItem | null, limit: number) {
  if (!selected) return stories
  const index = stories.indexOf(selected)
  if (index < limit) return stories
  const next = [...stories]
  next[index] = next[limit - 1]
  next[limit - 1] = selected
  return next
}

export function articlesOnWater(items: RouteItem[], today: RouteItem, seen: SeenMap, now = Date.now()) {
  const stories = [today]
  const byUrl = new Map(items.map(item => [item.url, item]))
  const history = Object.keys(seen).map(url => byUrl.get(url)).filter((item): item is RouteItem => !!item && item !== today)
  // Make room for recent reads without filling the water with the entire archive.
  const remaining = items.filter(item => item !== today && !seen[item.url])
  for (let i = 0; i < 4 && remaining.length; i++) {
    const next = pickWeighted(remaining, {}, now)
    stories.push(next)
    remaining.splice(remaining.indexOf(next), 1)
  }
  stories.splice(2, 0, ...history.slice(0, 1))
  return stories.concat(history.slice(1, 3))
}
