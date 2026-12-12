"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { singaporeDay, untilSingaporeMidnight } from "./clock"
import { fleetLayout } from "./fleet-motion"
import { anotherPick, articlesOnWater, dailyPick, editorialItems, keepOnWater, normalizeSeen, type SeenMap } from "./reading"
import { requestJson } from "./request"
import { normalizeRouteData, type RouteItem } from "./sources"

const SEEN_KEY = "sea-kayak:seen"
const DAILY_KEY = "sea-kayak:daily"
const LIVE_NEWS = "https://raw.githubusercontent.com/gongahkia/sea-kayak/main/data/routes.json"

async function readNews(url: string, signal: AbortSignal) {
  const data = await requestJson(url, { signal })
  if (!Array.isArray(data) || data.length > 20000) throw new Error("Invalid news snapshot")
  const items = editorialItems(normalizeRouteData(data))
  if (!items.length) throw new Error("No usable news")
  return items
}

export function useNews() {
  const [routes, setRoutes] = useState<RouteItem[]>([])
  const [stories, setStories] = useState<RouteItem[]>([])
  const [current, setCurrent] = useState<RouteItem | null>(null)
  const [seen, setSeen] = useState<SeenMap>({})
  const [newsError, setNewsError] = useState(false)
  const [newsWarning, setNewsWarning] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const previewed = useRef(new Set<string>())
  const lastPreview = useRef("")
  const sessionSeen = useRef<SeenMap>({})
  const close = useCallback(() => {
    const { limit } = fleetLayout(window.innerWidth, window.innerHeight)
    setStories(items => keepOnWater(items, current, limit))
    setCurrent(null)
  }, [current])
  const retry = () => setAttempt(value => value + 1)

  useEffect(() => {
    const now = Date.now(), day = singaporeDay(now)
    const checkDay = () => { if (singaporeDay() !== day) retry() }
    const timer = window.setTimeout(checkDay, untilSingaporeMidnight(now))
    document.addEventListener("visibilitychange", checkDay)
    return () => {
      clearTimeout(timer)
      document.removeEventListener("visibilitychange", checkDay)
    }
  }, [attempt])

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    setNewsError(false)
    setNewsWarning(false)
    void (async () => {
      let items: RouteItem[]
      let backup = false
      try { items = await readNews(LIVE_NEWS, signal) } catch (error) {
        if (signal.aborted) throw error
        items = await readNews("/routes.json", signal)
        backup = true
      }
      if (signal.aborted) return
      const now = Date.now(), day = singaporeDay(now)
      let saved: unknown
      try {
        sessionSeen.current = normalizeSeen(JSON.parse(localStorage.getItem(SEEN_KEY) || "{}"), now)
        saved = JSON.parse(localStorage.getItem(DAILY_KEY) || "null")
      } catch { setStorageError(true) }
      const history = normalizeSeen(sessionSeen.current, now)
      const today = dailyPick(items, history, day, saved, now)
      try {
        localStorage.setItem(DAILY_KEY, JSON.stringify({ day, url: today.url }))
        localStorage.setItem(SEEN_KEY, JSON.stringify(history))
      } catch { setStorageError(true) }
      previewed.current.clear()
      lastPreview.current = ""
      setSeen(history)
      setRoutes(items)
      setStories(articlesOnWater(items, today, history, now))
      setCurrent(null)
      setNewsWarning(backup)
    })().catch(() => { if (!signal.aborted) setNewsError(true) })
    return () => controller.abort()
  }, [attempt])

  function preview(article: RouteItem) {
    previewed.current.add(article.url)
    lastPreview.current = article.url
    setCurrent(article)
  }

  function paddle() {
    const { limit } = fleetLayout(window.innerWidth, window.innerHeight)
    const visible = stories.slice(0, limit)
    if (!visible.length) return
    const pool = visible.some(item => !seen[item.url] && !previewed.current.has(item.url)) ? visible : routes
    const next = (lastPreview.current && anotherPick(pool, seen, previewed.current, lastPreview.current)) || visible[0]
    if (!stories.includes(next)) {
      const updated = [...stories]
      // keep today's pick and the last departing boat when the fleet needs a new story
      const slot = visible.findIndex((item, i) => i > 0 && item.url !== lastPreview.current)
      if (slot > 0) updated[slot] = next
      else updated.push(next)
      setStories(updated)
    }
    preview(next)
  }

  function recordOpen(url: string) {
    const next = normalizeSeen({ ...seen, [url]: Date.now() })
    sessionSeen.current = next
    setSeen(next)
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(next)) } catch { setStorageError(true) }
  }

  return {
    stories, today: stories[0], current, seen, preview, paddle,
    close, recordOpen, newsError, newsWarning, storageError, retry,
  }
}
