"use client"

import { useRef, useEffect, useMemo, useState, type RefObject } from "react"
import { createFleet, createKayakMask, drawKayaker } from "../lib/kayaks"
import { approach, arrangeFleet, createFleetBodies, fleetLayout, getFleetClipBottom, resizeFleetBodies, stepFleet, type Approach, type FleetBody } from "../lib/fleet-motion"
import type { RouteItem } from "../lib/sources"
import { keepOnWater } from "../lib/reading"
import { createRippleLayer } from "../lib/ripples"
import { createReactions, drawReactions } from "../lib/reactions"

type WeatherCategory = "clear" | "cloudy" | "rain" | "storm"

interface WaveBackgroundProps {
  sgtHour: number
  weatherCategory: WeatherCategory
  stories: RouteItem[]
  current: RouteItem | null
  onPreview: (article: RouteItem) => void
  onArrival: (url: string | null) => void
  onDismiss: () => void
  shorelineRef: RefObject<HTMLCanvasElement | null>
  aboutTextRef: RefObject<HTMLDivElement | null>
  controlsRef: RefObject<HTMLDivElement | null>
  previewRef: RefObject<HTMLDivElement | null>
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function lerpColor(a: number[], b: number[], t: number): number[] {
  return a.map((v, i) => Math.round(lerp(v, b[i], t)))
}

const PALETTES = {
  night: {
    bg: [
      [10, 15, 40],
      [20, 30, 65],
      [15, 22, 50],
    ],
  },
  dawn: {
    bg: [
      [255, 175, 125],
      [245, 150, 160],
      [180, 195, 245],
    ],
  },
  day: {
    bg: [
      [186, 230, 253],
      [155, 215, 248],
      [164, 232, 242],
    ],
  },
  dusk: {
    bg: [
      [240, 135, 95],
      [175, 95, 155],
      [50, 50, 115],
    ],
  },
}

function getBgForHour(hour: number): number[][] {
  if (hour >= 6 && hour < 7.5) {
    const t = (hour - 6) / 1.5
    if (t < 0.5) {
      const b = t * 2
      return PALETTES.night.bg.map((c, i) => lerpColor(c, PALETTES.dawn.bg[i], b))
    }
    const b = (t - 0.5) * 2
    return PALETTES.dawn.bg.map((c, i) => lerpColor(c, PALETTES.day.bg[i], b))
  }
  if (hour >= 7.5 && hour < 18) return PALETTES.day.bg
  if (hour >= 18 && hour < 19.5) {
    const t = (hour - 18) / 1.5
    if (t < 0.5) {
      const b = t * 2
      return PALETTES.day.bg.map((c, i) => lerpColor(c, PALETTES.dusk.bg[i], b))
    }
    const b = (t - 0.5) * 2
    return PALETTES.dusk.bg.map((c, i) => lerpColor(c, PALETTES.night.bg[i], b))
  }
  return PALETTES.night.bg
}

interface Crest {
  x: number
  y: number
  driftSpeed: number
  size: number
  baseOpacity: number
  wobblePhaseX: number
  wobbleFreqX: number
  wobbleAmpX: number
  wobblePhaseY: number
  wobbleFreqY: number
  wobbleAmpY: number
  life: number
  fadeIn: number
  fadeOutStart: number
  maxLife: number
}

function spawnCrest(w: number, h: number): Crest {
  const maxLife = 200 + Math.random() * 400
  return {
    x: Math.random() * w,
    y: Math.random() * h,
    driftSpeed: 0.08 + Math.random() * 0.25,
    size: 10 + Math.random() * 16,
    baseOpacity: 0.15 + Math.random() * 0.2,
    wobblePhaseX: Math.random() * Math.PI * 2,
    wobbleFreqX: 0.15 + Math.random() * 0.35,
    wobbleAmpX: 8 + Math.random() * 14,
    wobblePhaseY: Math.random() * Math.PI * 2,
    wobbleFreqY: 0.1 + Math.random() * 0.25,
    wobbleAmpY: 3 + Math.random() * 6,
    life: 0,
    fadeIn: 40 + Math.random() * 60,
    fadeOutStart: maxLife * (0.6 + Math.random() * 0.25),
    maxLife,
  }
}

export default function WaveBackground({ sgtHour, weatherCategory, stories, current, onPreview, onArrival, onDismiss, shorelineRef, aboutTextRef, controlsRef, previewRef }: WaveBackgroundProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hitLayer = useRef<HTMLDivElement>(null)
  const hovered = useRef<string | null>(null)
  const focused = useRef<string | null>(null)
  const started = useRef(0)
  const [layout, setLayout] = useState(() => fleetLayout(0, 0))
  const visible = useMemo(() => keepOnWater(stories, current, layout.limit).slice(0, layout.limit), [stories, layout, current])
  const fleet = useMemo(() => arrangeFleet(createFleet(visible.map(item => item.url)), layout.landscape), [visible, layout])
  const stateRef = useRef({ sgtHour, weatherCategory, fleet, current, onArrival, layout })
  useEffect(() => {
    stateRef.current = { sgtHour, weatherCategory, fleet, current, onArrival, layout }
  }, [sgtHour, weatherCategory, fleet, current, onArrival, layout])

  useEffect(() => {
    if (!current) return
    hovered.current = focused.current = null
    onArrival(null)
    started.current = performance.now()
    if (!canvasRef.current?.getContext("2d") || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onArrival(current.url)
      return
    }
    // Some browsers suspend animation frames while keeping the page interactive.
    const timeout = window.setTimeout(() => onArrival(current.url), 1600)
    return () => clearTimeout(timeout)
  }, [current, onArrival])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const kayakMask = createKayakMask()
    const reactions = createReactions()
    let tapRipples: ReturnType<typeof createRippleLayer> = null
    let animId: number
    let time = 0
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    let previousFrame = 0
    let bodies: FleetBody[] = []
    let trip: Approach | null = null
    let previousFleet = stateRef.current.fleet
    let previousLayout = stateRef.current.layout
    let previousWidth = 0
    let previousHeight = 0
    let lastHitUpdate = 0

    const resize = () => {
      const { innerWidth: width, innerHeight: height } = window
      tapRipples = null
      setLayout(fleetLayout(width, height))
      const dpr = window.devicePixelRatio || 1
      canvas.width = window.innerWidth * dpr
      canvas.height = window.innerHeight * dpr
      canvas.style.width = `${window.innerWidth}px`
      canvas.style.height = `${window.innerHeight}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    const splash = (event: MouseEvent) => {
      const now = performance.now()
      const { clientX: x, clientY: y } = event
      tapRipples ??= createRippleLayer(window.innerWidth, window.innerHeight)
      tapRipples?.tap(x, y, now)
      const visible = bodies.filter((_, i) => (hitLayer.current?.children[i] as HTMLElement)?.style.visibility === "visible")
      reactions.splash(visible, x, y, now)
    }
    resize()
    canvas.addEventListener("click", splash)
    window.addEventListener("resize", resize)

    const CREST_COUNT = 120
    const w0 = window.innerWidth
    const h0 = window.innerHeight
    const crests: Crest[] = Array.from({ length: CREST_COUNT }, () => {
      const c = spawnCrest(w0, h0)
      c.life = Math.random() * c.maxLife * 0.8
      return c
    })

    let ripples: Array<{
      x: number; y: number
      radius: number; maxRadius: number
      expandSpeed: number; opacity: number
    }> = []
    let prevWeather = ""
    let flashOpacity = 0
    let nextFlash = Infinity

    const spawnRipple = (w: number, h: number) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      radius: 0,
      maxRadius: 6 + Math.random() * 10,
      expandSpeed: 0.3 + Math.random() * 0.5,
      opacity: 0.3 + Math.random() * 0.25,
    })

    const draw = (timestamp: number) => {
      const elapsed = previousFrame ? Math.min((timestamp - previousFrame) / 1000, 0.05) : 0
      previousFrame = timestamp
      const dt = motionQuery.matches ? 0 : elapsed
      time += dt
      const { sgtHour: hour, weatherCategory: weather, fleet: currentFleet, current, onArrival, layout } = stateRef.current
      const w = window.innerWidth
      const h = window.innerHeight

      if (weather !== prevWeather) {
        prevWeather = weather
        const count = weather === "storm" ? 180 : weather === "rain" ? 80 : 0
        ripples = Array.from({ length: count }, () => {
          const r = spawnRipple(w, h)
          r.radius = Math.random() * r.maxRadius
          return r
        })
        if (weather === "storm") {
          nextFlash = timestamp + 3000 + Math.random() * 7000
        } else {
          nextFlash = Infinity
          flashOpacity = 0
        }
      }

      ctx.clearRect(0, 0, w, h)

      const bg = getBgForHour(hour)

      const grad = ctx.createLinearGradient(0, 0, 0, h)
      grad.addColorStop(0, `rgb(${bg[0].join(",")})`)
      grad.addColorStop(0.5, `rgb(${bg[1].join(",")})`)
      grad.addColorStop(1, `rgb(${bg[2].join(",")})`)
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)

      if (weather === "cloudy") {
        ctx.fillStyle = "rgba(140,150,165,0.18)"
        ctx.fillRect(0, 0, w, h)
      }

      // Draw "(" crest particles with fade lifecycle and organic undulation
      ctx.textBaseline = "middle"
      ctx.textAlign = "center"
      for (const c of crests) {
        c.life += dt * 60
        // Fade in / out opacity
        let alpha = c.baseOpacity
        if (c.life < c.fadeIn) {
          alpha *= c.life / c.fadeIn
        } else if (c.life > c.fadeOutStart) {
          alpha *= 1 - (c.life - c.fadeOutStart) / (c.maxLife - c.fadeOutStart)
        }
        // Compound wobble for organic wave motion
        const wx =
          Math.sin(time * c.wobbleFreqX + c.wobblePhaseX) * c.wobbleAmpX +
          Math.sin(time * c.wobbleFreqX * 0.6 + c.wobblePhaseX * 1.4) * c.wobbleAmpX * 0.4
        const wy =
          Math.sin(time * c.wobbleFreqY + c.wobblePhaseY) * c.wobbleAmpY
        ctx.save()
        ctx.translate(c.x + wx, c.y + wy)
        ctx.rotate(Math.PI / 2)
        ctx.font = `bold ${c.size}px Arial, sans-serif`
        ctx.fillStyle = `rgba(255,255,255,${Math.max(0, alpha)})`
        ctx.fillText("(", 0, 0)
        ctx.restore()
        c.y -= c.driftSpeed * dt * 60
        // Respawn when life expires or drifts off screen
        if (c.life >= c.maxLife || c.y < -c.size * 2) {
          const fresh = spawnCrest(w, h)
          Object.assign(c, fresh)
        }
      }

      const isNightish = hour >= 19 || hour < 6.5
      // Rain ripples (top-down droplet impacts)
      if (weather === "rain" || weather === "storm") {
        ctx.lineWidth = 1
        for (const r of ripples) {
          const life = r.radius / r.maxRadius
          const alpha = r.opacity * (1 - life)
          if (alpha > 0.01) {
            ctx.beginPath()
            ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2)
            ctx.strokeStyle = isNightish
              ? `rgba(180,200,255,${alpha})`
              : `rgba(255,255,255,${alpha})`
            ctx.stroke()
            // Inner dot at impact center for fresh ripples
            if (life < 0.3) {
              ctx.beginPath()
              ctx.arc(r.x, r.y, 1, 0, Math.PI * 2)
              ctx.fillStyle = isNightish
                ? `rgba(180,200,255,${alpha * 0.8})`
                : `rgba(255,255,255,${alpha * 0.8})`
              ctx.fill()
            }
          }
          r.radius += r.expandSpeed * dt * 60
          if (r.radius >= r.maxRadius) {
            Object.assign(r, spawnRipple(w, h))
          }
        }
      }

      const resized = previousWidth !== w || previousHeight !== h
      const changed = resized || currentFleet !== previousFleet
      if (changed) {
        if (previousWidth && previousHeight && resized) {
          resizeFleetBodies(bodies, w / previousWidth, h / previousHeight)
        }
        const reposition = motionQuery.matches || previousLayout !== layout
        bodies = createFleetBodies(currentFleet, w, h, reposition ? [] : bodies)
        previousFleet = currentFleet
        previousLayout = layout
        previousWidth = w
        previousHeight = h
      }
      const bubble = previewRef.current?.getBoundingClientRect()
      const landing = previewRef.current?.querySelector(".kayak-landing")?.getBoundingClientRect()
      const selected = bodies.find(body => body.id === current?.url)
      if (bubble && landing && selected) {
        const destination = { x: landing.left, y: landing.top, vertical: landing.left < bubble.left }
        if (!trip || trip.id !== selected.id) trip = approach(selected, destination)
        trip.destination = destination
        trip.elapsed = motionQuery.matches ? trip.duration : Math.max(0, (timestamp - started.current) / 1000 - dt)
      } else trip = null
      const arrived = trip?.arrived
      const waves = tapRipples?.update(timestamp, motionQuery.matches) ? tapRipples : null
      stepFleet(bodies, dt, w, h, {
        fleet: currentFleet, time, trip, held: hovered.current ?? focused.current, currentAt: waves?.currentAt,
        onBump: changed ? undefined : (a, b) => reactions.bump(a, b, timestamp),
      })
      if (trip?.arrived && !arrived) onArrival(trip.id)
      const shoreTop = shorelineRef.current?.getBoundingClientRect().top ?? Infinity
      const textTop = aboutTextRef.current?.getBoundingClientRect().top ?? Infinity
      const waterBottom = getFleetClipBottom(h, shoreTop, textTop)
      if (hitLayer.current) hitLayer.current.hidden = waterBottom === 0
      if (waterBottom > 0) {
        ctx.save()
        ctx.beginPath()
        ctx.rect(0, 0, w, waterBottom)
        ctx.clip()
        waves?.draw(ctx, isNightish)
        const rect = bubble ?? controlsRef.current?.getBoundingClientRect()
        const updateHits = changed || timestamp - lastHitUpdate > (waves ? 30 : 60)
        if (updateHits) lastHitUpdate = timestamp
        currentFleet.forEach((kayak, index) => {
          const body = bodies[index]
          const moving = trip?.id === kayak.id
          const clearance = !moving && rect && (!bubble || trip?.arrived) ? Math.hypot(
            Math.max(0, rect.left - body.x, body.x - rect.right),
            Math.max(0, rect.top - body.y, body.y - rect.bottom)
          ) : Infinity
          ctx.globalAlpha = Math.max(0, Math.min(1, (clearance - 12) / (body.radius * 0.6)))
          const highlight = !moving && (hovered.current === kayak.id || focused.current === kayak.id)
          const pose = drawKayaker(ctx, kayak, w, body, time, body.zoom, highlight ? kayakMask : null)
          const hit = hitLayer.current?.children[index] as HTMLButtonElement | undefined
          if (!hit) return
          hit.style.visibility = ctx.globalAlpha < 0.5 || body.y < 0 || body.y > waterBottom ? "hidden" : "visible"
          if (updateHits || moving || highlight) {
            hit.style.width = `${Math.max(36, 44 / pose.scale)}px`
            hit.style.height = `${Math.max(pose.length + 12, 54 / pose.scale)}px`
            hit.style.transform = `translate3d(${body.x}px,${body.y}px,0) translate(-50%,-50%) rotate(${pose.angle}rad) scale(${pose.scale})`
            pose.paddles.forEach(({ seat, twist, shaftY, reach }, i) => {
              const paddle = hit.children[i] as HTMLElement
              paddle.style.transform = `translateY(${seat}px) rotate(${twist}rad) translateY(${shaftY}px) rotate(${reach}rad)`
            })
          }
        })
        drawReactions(ctx, reactions.active(timestamp), bodies, timestamp, w, waterBottom, isNightish, rect, current?.url)
        ctx.restore()
      }

      // Thunder flash
      if (weather === "storm" && !motionQuery.matches) {
        if (timestamp >= nextFlash) {
          flashOpacity = 0.35
          nextFlash = timestamp + 4000 + Math.random() * 8000
        }
        if (flashOpacity > 0) {
          ctx.fillStyle = `rgba(255,255,255,${flashOpacity})`
          ctx.fillRect(0, 0, w, h)
          flashOpacity *= 0.82
          if (flashOpacity < 0.01) flashOpacity = 0
        }
      }

      animId = requestAnimationFrame(draw)
    }

    animId = requestAnimationFrame(draw)

    return () => {
      canvas.removeEventListener("click", splash)
      window.removeEventListener("resize", resize)
      cancelAnimationFrame(animId)
    }
  }, [shorelineRef, aboutTextRef, controlsRef, previewRef])

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        data-kayak-count={fleet.length}
        onClick={current ? onDismiss : undefined}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100vw",
          height: "100vh",
          zIndex: 0,
          touchAction: "manipulation",
          WebkitTapHighlightColor: "transparent",
        }}
      />
      <div ref={hitLayer} className="fixed inset-0 pointer-events-none z-[1] overflow-hidden">
        {visible.map((item, index) => (
          <button
            key={item.url}
            type="button"
            disabled={current === item}
            aria-label={`Preview ${item.title || "article"}`}
            aria-haspopup="dialog"
            className="kayak-target"
            style={{ visibility: "hidden" }}
            onPointerEnter={() => { if (current !== item) hovered.current = item.url }}
            onPointerLeave={() => { hovered.current = null }}
            onFocus={() => { focused.current = item.url }}
            onBlur={() => { focused.current = null }}
            onClick={() => onPreview(item)}
          >
            {fleet[index].paddlers.map((_, i) => <span key={i} aria-hidden="true" />)}
          </button>
        ))}
      </div>
    </>
  )
}
