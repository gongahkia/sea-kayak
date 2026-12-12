import type { FleetBody } from "./fleet-motion"

const remarks = [
  "Whoa!", "Steady lah!", "My notes!", "Cut it out!", "Don’t tip me!", "Objection!", "Not again!", "I just dried off!",
]
const apologies = [["Oops, sorry!", "My bad!"], ["Sorry!", "My fault!"], ["Pardon me!", "Sorry too!"]]
const lifetime = 2100

type Line = { text: string, start: number, above?: boolean }

export function createReactions() {
  const lines = new Map<string, Line>()
  const contacts = new Map<string, number>()
  const taps: number[] = []
  let remark = Math.floor(Math.random() * remarks.length)
  let apology = 0
  let nextReply = 0

  function splash(boats: FleetBody[], x: number, y: number, now: number) {
    taps.push(now)
    if (taps.length > 3) taps.shift()
    if (taps.length < 3 || now - taps[0] > 1800 || now < nextReply) return
    let nearest: FleetBody | undefined
    let distance = Infinity
    for (const boat of boats) {
      if (lines.has(boat.id)) continue
      const d = Math.hypot(boat.x - x, boat.y - y)
      if (d < distance) {
        nearest = boat
        distance = d
      }
    }
    if (!nearest) return
    const start = now + Math.min(700, distance * 3)
    lines.set(nearest.id, { text: remarks[remark], start })
    remark = (remark + 1) % remarks.length
    taps.length = 0
    nextReply = start + 1500
  }

  function bump(a: string, b: string, now: number) {
    // sustained contact across frames is a single bump
    const pair = [a, b].sort().join("\n")
    const last = contacts.get(pair)
    contacts.set(pair, now)
    if (last !== undefined && now - last < lifetime) return
    const [first, second] = apologies[apology]
    apology = (apology + 1) % apologies.length
    lines.set(a, { text: first, start: now })
    lines.set(b, { text: second, start: now + 220 })
    nextReply = now + lifetime + 220
  }

  function active(now: number) {
    for (const [id, line] of lines) if (now >= line.start + lifetime) lines.delete(id)
    for (const [pair, last] of contacts) if (now >= last + lifetime) contacts.delete(pair)
    return lines
  }

  return { splash, bump, active }
}

type Bounds = { left: number, right: number, top: number, bottom: number }

export function drawReactions(
  ctx: CanvasRenderingContext2D, lines: Map<string, Line>, boats: FleetBody[], now: number,
  width: number, bottom: number, night: boolean, blocked?: Bounds, speaker?: string
) {
  if (!lines.size) return
  const occupied = blocked ? [blocked] : []
  const ink = night ? "#e0f2fe" : "#101820"
  const paper = night ? "#172338" : "#fff"
  ctx.save()
  ctx.font = "bold 12px Arial, sans-serif"
  ctx.textAlign = "center"
  ctx.textBaseline = "middle"
  ctx.lineWidth = 1.5
  ctx.lineJoin = "round"
  for (const [id, line] of lines) {
    const boat = boats.find(body => body.id === id)
    const age = now - line.start
    if (!boat || id === speaker || age < 0 || boat.y < 0 || boat.y > bottom) continue
    const preferredWidth = Math.ceil(ctx.measureText(line.text).width) + 20, h = 26
    const gap = boat.radius * 0.8 * boat.zoom + 8
    for (const above of line.above === false ? [false, true] : [true, false]) {
      const y = Math.round(above ? boat.y - gap - h : boat.y + gap)
      if (y < 5 || y + h > bottom - 5) continue
      // slide along the edge of the controls on short landscape screens
      let left = 5, right = width - 5
      for (const r of occupied) {
        if (y >= r.bottom + 5 || y + h <= r.top - 5) continue
        if (boat.x <= r.left) right = Math.min(right, r.left - 5)
        else if (boat.x >= r.right) left = Math.max(left, r.right + 5)
        else right = left
      }
      const w = Math.min(preferredWidth, Math.floor(right - left))
      if (w < Math.min(78, preferredWidth)) continue
      const x = Math.round(Math.max(left, Math.min(right - w, boat.x - w / 2)))
      const tail = Math.max(14, Math.min(w - 14, boat.x - x))
      line.above = above
      occupied.push({ left: x, right: x + w, top: y, bottom: y + h })
      ctx.globalAlpha = Math.min(1, age / 100, (lifetime - age) / 240)
      ctx.save()
      ctx.translate(x, above ? y : y + h)
      if (!above) ctx.scale(1, -1)
      ctx.beginPath()
      ctx.moveTo(10, 0)
      ctx.arcTo(w, 0, w, h, 10)
      ctx.arcTo(w, h, 0, h, 10)
      ctx.lineTo(tail + 5, h)
      ctx.lineTo(tail, h + 6)
      ctx.lineTo(tail - 5, h)
      ctx.arcTo(0, h, 0, 0, 10)
      ctx.arcTo(0, 0, w, 0, 10)
      ctx.closePath()
      ctx.fillStyle = paper
      ctx.strokeStyle = ink
      ctx.fill()
      ctx.stroke()
      ctx.restore()
      ctx.fillStyle = ink
      ctx.fillText(line.text, x + w / 2, y + h / 2 + 0.5, w - 14)
      break
    }
  }
  ctx.restore()
}
