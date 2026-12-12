import type { Kayaker } from "./kayaks"

export type FleetBody = {
  id: string
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  heading: number
  strokeTime: number
  effort: number
  zoom: number
}

const GAP = 8

const wide = { limit: 8, landscape: false }
const compact = { limit: 4, landscape: false }
const landscape = { limit: 4, landscape: true }

export function fleetLayout(width: number, height: number) {
  if (width >= 900 && height >= 570) return wide
  return width >= 460 && height <= 480 ? landscape : compact
}

// Keep open water around the buttons, including on narrow phones.
const berths = [
  [0.22, 0.16], [0.74, 0.84], [0.77, 0.17], [0.24, 0.82],
  [0.89, 0.50], [0.11, 0.49], [0.48, 0.84], [0.51, 0.15],
]

export function arrangeFleet(fleet: Kayaker[], landscape: boolean) {
  const slots = landscape ? [[0.1, 0.22], [0.9, 0.78], [0.9, 0.22], [0.1, 0.78]] : berths
  return fleet.slice(0, slots.length).map((kayak, i) => ({
    ...kayak,
    scale: kayak.scale * (landscape ? 0.82 : 1),
    x: slots[i][0] + (kayak.x - 0.5) * (landscape ? 0.02 : 0.08),
    y: slots[i][1] + (kayak.y - 0.5) * 0.06,
  }))
}

export function createFleetBodies(
  fleet: Kayaker[],
  width: number,
  height: number,
  previous: FleetBody[] = []
): FleetBody[] {
  const saved = new Map(previous.map((body) => [body.id, body]))
  const bodies = fleet.map((kayak) => ({
    id: kayak.id,
    x: saved.get(kayak.id)?.x ?? kayak.x * width,
    y: saved.get(kayak.id)?.y ?? kayak.y * height,
    vx: saved.get(kayak.id)?.vx ?? Math.sin(kayak.heading) * 4,
    vy: saved.get(kayak.id)?.vy ?? -Math.cos(kayak.heading) * 4,
    heading: saved.get(kayak.id)?.heading ?? kayak.heading,
    strokeTime: saved.get(kayak.id)?.strokeTime ?? 0,
    effort: saved.get(kayak.id)?.effort ?? 0.45,
    zoom: saved.get(kayak.id)?.zoom ?? 1,
    radius: kayak.radius * kayak.scale * (width < 640 ? 0.8 : 1)
  }))
  const placed = bodies.filter((body) => saved.has(body.id))
  for (const body of bodies) {
    if (saved.has(body.id)) continue
    contain(body, width, height)
    packAbove(body, placed, placed.length)
    placed.push(body)
  }
  return bodies
}

export function getFleetClipBottom(height: number, shoreTop = Infinity, textTop = Infinity): number {
  return Math.max(0, Math.min(height, shoreTop - 12, textTop - 20))
}

export function resizeFleetBodies(bodies: FleetBody[], scaleX: number, scaleY: number) {
  for (const body of bodies) {
    body.x *= scaleX
    body.y *= scaleY
  }
}

function contain(body: FleetBody, width: number, height: number, keepVisible = false) {
  const left = Math.min(width / 2, body.radius + GAP)
  const right = Math.max(width / 2, width - body.radius - GAP)
  if (body.x < left) {
    body.x = left
    body.vx = Math.abs(body.vx)
  }
  if (body.x > right) {
    body.x = right
    body.vx = -Math.abs(body.vx)
  }
  if (body.y > height - body.radius - GAP) {
    body.y = height - body.radius - GAP
    body.vy = -Math.abs(body.vy)
  }
  if (keepVisible && body.y < body.radius + GAP) {
    body.y = body.radius + GAP
    body.vy = Math.abs(body.vy)
  }
}

// use open water above the page only when admitting a new boat or resolving a crowded layout.
function packAbove(body: FleetBody, placed: FleetBody[], count: number) {
  for (let pass = 0; pass < count; pass++) {
    let moved = false
    for (let j = 0; j < count; j++) {
      const other = placed[j]
      const separation = body.radius + other.radius + GAP
      const dx = body.x - other.x
      if (Math.hypot(dx, body.y - other.y) < separation) {
        body.y = other.y - Math.sqrt(Math.max(0, separation * separation - dx * dx)) - 0.01
        body.vy = -Math.abs(body.vy)
        moved = true
      }
    }
    if (!moved) break
  }
}

type Point = { x: number, y: number, vertical?: boolean }

export function approach(body: FleetBody, destination: Point) {
  const distance = Math.hypot(body.x - destination.x, body.y - destination.y)
  return {
    id: body.id, start: { x: body.x, y: body.y, zoom: body.zoom }, heading: body.heading,
    duration: Math.min(1.45, 0.65 + distance / 850),
    elapsed: 0, destination, arrived: false,
  }
}

export type Approach = ReturnType<typeof approach>

function turn(from: number, to: number, fraction: number) {
  return from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * fraction
}

function paddleOver(body: FleetBody, trip: Approach, dt: number) {
  trip.elapsed += dt
  const progress = Math.min(1, trip.elapsed / trip.duration)
  // Glide to a stop broadside to the speech bubble, even after rotation.
  const t = progress * progress * (3 - 2 * progress)
  const { start, destination: end } = trip
  const offset = end.vertical ? start.y - end.y : start.x - end.x
  const bend = (offset < 0 ? -1 : 1) * Math.min(145, Math.max(36, Math.abs(offset) * 0.6))
  const cx = end.x + (end.vertical ? 0 : bend), cy = end.y + (end.vertical ? bend : 0)
  body.x = (1 - t) ** 2 * start.x + 2 * t * (1 - t) * cx + t * t * end.x
  body.y = (1 - t) ** 2 * start.y + 2 * t * (1 - t) * cy + t * t * end.y
  body.zoom = start.zoom + (1.45 - start.zoom) * t
  const angle = Math.atan2((1 - t) * (cx - start.x) + t * (end.x - cx), (1 - t) * (start.y - cy) + t * (cy - end.y))
  body.heading = turn(trip.heading, angle, Math.min(1, progress * 4))
  body.vx = body.vy = 0
  body.effort = Math.sin(Math.PI * progress)
  body.strokeTime += dt * (0.3 + body.effort * 5.5)
  trip.arrived = progress === 1
}

function cruise(body: FleetBody, kayak: Kayaker, width: number, height: number, time: number, dt: number) {
  const phase = kayak.phase + time * (0.19 + kayak.scale * 0.12)
  const sweep = Math.abs(kayak.x - 0.5) > 0.35 ? 0.02 : 0.07
  const dx = kayak.x * width + Math.cos(phase) * Math.min(60, width * sweep) - body.x
  const dy = kayak.y * height + Math.sin(phase) * Math.min(36, height * 0.035) - body.y
  // A paddle stroke adds thrust, followed by a short coast.
  const effort = 0.48 + 0.28 * Math.sin(phase * 2)
  const distance = Math.hypot(dx, dy)
  const returnSpeed = Math.min(230, Math.max(0, distance - 60))
  const speed = Math.min(distance * 1.5, 12 + 19 * effort + 5 * Math.sin(body.strokeTime * 3) + returnSpeed)
  body.heading = turn(body.heading, Math.atan2(dx, -dy), Math.min(1, dt * (distance > 90 ? 7 : 3.5)))
  body.vx = Math.sin(body.heading) * speed
  body.vy = -Math.cos(body.heading) * speed
  body.zoom = Math.max(1, body.zoom - dt * 0.6)
  body.effort = effort
  body.strokeTime += dt * (0.9 + 1.8 * effort)
}

type Navigation = {
  fleet: Kayaker[]
  time: number
  trip: Approach | null
  held?: string | null
  currentAt?: (x: number, y: number) => { x: number, y: number }
  onBump?: (a: string, b: string) => void
}

// project the hull and paddle reach onto the direction of contact
function contactRadius(body: FleetBody, kayak: Kayaker, nx: number, ny: number) {
  const sin = Math.sin(body.heading), cos = Math.cos(body.heading)
  const along = Math.abs(nx * sin - ny * cos)
  const across = Math.abs(nx * cos + ny * sin)
  const hull = Math.hypot(kayak.length * 0.5 * along, kayak.beam * across)
  const paddle = 32 * across + (kayak.paddlers.length === 2 ? 18 : 3) * along
  return Math.max(hull, paddle) * body.zoom * body.radius / kayak.radius
}

export function stepFleet(bodies: FleetBody[], elapsed: number, width: number, height: number, navigation?: Navigation) {
  const dt = Math.max(0, Math.min(elapsed, 0.05))
  const upperWater = -Math.max(height, bodies.length * 150)
  const trip = navigation?.trip
  for (const [i, body] of bodies.entries()) {
    if (trip && body.id === trip.id) {
      paddleOver(body, trip, dt)
      continue
    }
    if (body.id === navigation?.held) continue
    if (navigation && dt > 0) {
      cruise(body, navigation.fleet[i], width, height, navigation.time, dt)
      const drift = navigation.currentAt?.(body.x, body.y)
      if (drift) {
        body.vx += drift.x
        body.vy += drift.y
      }
    }
    if (body.y < upperWater) body.vy = Math.abs(body.vy)
    const speed = Math.hypot(body.vx, body.vy)
    if (!navigation && speed > 10) {
      body.vx *= 10 / speed
      body.vy *= 10 / speed
    }
    body.x += body.vx * dt
    body.y += body.vy * dt
    contain(body, width, height, !!navigation)
  }
  for (let pass = 0; pass < 4; pass++) {
    let touching = false
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i],
          b = bodies[j]
        const dx = b.x - a.x,
          dy = b.y - a.y
        const distance = Math.hypot(dx, dy)
        const clearance = a.radius + b.radius + GAP
        if (distance >= clearance * (navigation ? Math.max(a.zoom, b.zoom) : 1)) continue
        const nx = distance > 0.0001 ? dx / distance : 0
        const ny = distance > 0.0001 ? dy / distance : 1
        const separation = navigation
          ? contactRadius(a, navigation.fleet[i], nx, ny) + contactRadius(b, navigation.fleet[j], nx, ny) + 2
          : clearance
        if (distance >= separation) continue
        const push = separation - distance + 0.001
        const share = a.id === trip?.id ? 0 : b.id === trip?.id ? 1 : 0.5
        a.x -= nx * push * share
        a.y -= ny * push * share
        b.x += nx * push * (1 - share)
        b.y += ny * push * (1 - share)
        const approach = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
        const arriving = trip && !trip.arrived && (a.id === trip.id || b.id === trip.id)
        if (pass === 0 && dt > 0 && (approach < 0 || (arriving && push > 1))) {
          navigation?.onBump?.(a.id, b.id)
        }
        if (approach < 0) {
          const impulse = -approach * 0.85
          a.vx -= impulse * nx
          a.vy -= impulse * ny
          b.vx += impulse * nx
          b.vy += impulse * ny
        }
        touching = true
      }
    }
    for (const body of bodies) if (body.id !== trip?.id) contain(body, width, height, !!navigation)
    if (!touching) break
  }

  // The small interactive fleet can steer clear. Packing a moving speaker's
  // neighbours above the viewport would make them jump out of the water.
  if (!navigation) for (let i = 0; i < bodies.length; i++) packAbove(bodies[i], bodies, i)
}
