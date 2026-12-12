"use client"

import { useEffect, useRef, type RefObject } from "react"
import { getSourceLabel, previewCopy, type RouteItem } from "../lib/sources"

const dateFormat = new Intl.DateTimeFormat("en-SG", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Singapore",
})

interface ArticleBubbleProps {
  article: RouteItem
  bubbleRef: RefObject<HTMLDivElement | null>
  arrived: boolean
  today: boolean
  opened: boolean
  isNight: boolean
  onRead: (url: string) => void
  onClose: () => void
}

export default function ArticleBubble({
  article, bubbleRef, arrived, today, opened, isNight, onRead, onClose,
}: ArticleBubbleProps) {
  const titleRef = useRef<HTMLHeadingElement>(null)
  const { title, citation, description } = previewCopy(article)
  const source = getSourceLabel(article.url, article.title)
  const pdf = /\.pdf$/i.test(new URL(article.url).pathname)
  const published = Date.parse(article.published || "")
  const archive = Number.isFinite(published) && Date.now() - published > 7 * 86_400_000

  useEffect(() => {
    if (arrived) titleRef.current?.focus({ preventScroll: true })
  }, [arrived])

  return (
    <div className="story-stage">
      {!arrived && <span className="sr-only" role="status">A kayaker is paddling over.</span>}
      <div ref={bubbleRef} className={arrived ? "relative pointer-events-auto" : "relative invisible"}>
        <span className="kayak-landing" aria-hidden="true" />
        <div
          role="dialog"
          aria-labelledby="story-title"
          className={`story-bubble ${arrived ? "story-arrived" : ""} ${isNight ? "story-night" : ""}`}
        >
          <svg className="story-tail" width="52" height="32" viewBox="0 0 52 32" aria-hidden="true">
            <rect x="2" y="29.5" width="48" height="5" fill="var(--paper)" />
            <path d="M2 30.5 Q19 23 20 3 Q28 25 50 30.5" fill="var(--paper)" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div className="flex items-center justify-between gap-2 pl-5 pr-2 pt-2 sm:pl-6">
            <div className="text-xs font-semibold leading-5 break-words" data-source-banner>
              {source}
              {Number.isFinite(published) && <time className="whitespace-nowrap font-normal" dateTime={article.published}> · {dateFormat.format(published)}</time>}
              {pdf && <span className="whitespace-nowrap"> · {source === "Parliament" && citation.startsWith("Bill No.") ? "First reading PDF" : "PDF"}</span>}
            </div>
            <button type="button" className="grid place-items-center min-w-11 h-11 rounded-full hover:bg-slate-400/15" aria-label="Close preview" onClick={onClose}>
              <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16" /></svg>
            </button>
          </div>
          <div className="story-copy overflow-y-auto overscroll-contain px-5 pb-4 sm:px-6">
            <h2 id="story-title" ref={titleRef} tabIndex={-1} className="text-balance text-xl sm:text-2xl font-bold leading-tight tracking-tight outline-none">{title}</h2>
            {citation && <p className="mt-2 text-sm font-mono">{citation}</p>}
            {description && <p className="mt-3 text-sm leading-relaxed opacity-80">{description}</p>}
            {(today || archive) && <p className="mt-3 text-xs italic">{archive ? "From the archive" : "Today’s pick"}</p>}
          </div>
          <div className="px-5 pb-5 sm:px-6 sm:pb-6">
            <a href={article.url} target="_blank" rel="noopener noreferrer" className="story-open" onClick={() => onRead(article.url)}>
              {opened ? "Read again" : "Read article"} <span aria-hidden="true">↗</span>
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
