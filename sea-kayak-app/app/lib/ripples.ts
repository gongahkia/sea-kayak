const DURATION_MS = 1400
const MAX_DROPS = 40
const BAND_WIDTH = 24
const SAMPLES_PER_CELL = 8

// a leading crest and two shorter, softer waves behind it
const profile = Float32Array.from({ length: BAND_WIDTH * SAMPLES_PER_CELL + 1 }, (_, i) => {
  const u = i / (BAND_WIDTH * SAMPLES_PER_CELL)
  const wave = Math.sin(2 * Math.PI * u * (2.4 + 0.6 * u))
  return wave ** 5 * (1 - u)
})

export function createRippleField(width: number, height: number) {
  // cap the work per frame independently of device pixel ratio
  const spacing = Math.max(2, Math.sqrt(width * height / 300_000))
  const columns = Math.ceil(width / spacing), rows = Math.ceil(height / spacing)
  const values = new Float32Array(columns * rows)
  const drops: { x: number, y: number, start: number, radius: number, push: number }[] = []

  function tap(x: number, y: number, start: number) {
    if (drops.length >= MAX_DROPS) drops.shift()
    drops.push({ x: x / spacing, y: y / spacing, start, radius: 0, push: 0 })
  }

  function update(now: number, reducedMotion = false) {
    if (!drops.length) return false
    const duration = reducedMotion ? 300 : DURATION_MS
    while (drops.length && now - drops[0].start >= duration) drops.shift()
    values.fill(0)
    for (const drop of drops) {
      const age = Math.max(0, now - drop.start)
      const radius = reducedMotion ? 10 : 5 + age * 0.075
      const amplitude = 1 - age / duration
      drop.radius = radius
      drop.push = reducedMotion ? 0 : amplitude
      const outerSquared = radius * radius, innerSquared = Math.max(0, radius - BAND_WIDTH) ** 2
      const top = Math.max(0, Math.floor(drop.y - radius))
      const bottom = Math.min(rows, Math.ceil(drop.y + radius))
      const left = Math.max(0, Math.floor(drop.x - radius))
      const right = Math.min(columns, Math.ceil(drop.x + radius))
      for (let y = top; y < bottom; y++) {
        const dy = y + 0.5 - drop.y
        for (let x = left; x < right; x++) {
          const dx = x + 0.5 - drop.x
          const d2 = dx * dx + dy * dy
          if (d2 >= outerSquared || d2 < innerSquared) continue
          const sample = Math.floor((radius - Math.sqrt(d2)) * SAMPLES_PER_CELL)
          // add signed heights before shading so opposing waves cancel
          values[y * columns + x] += amplitude * profile[sample]
        }
      }
    }
    return drops.length > 0
  }

  function currentAt(x: number, y: number) {
    let vx = 0, vy = 0
    for (const drop of drops) {
      const dx = x / spacing - drop.x, dy = y / spacing - drop.y
      const distance = Math.hypot(dx, dy)
      // the hull picks up the passing wave over its width, not each individual glint
      const offset = (drop.radius - distance - 5) / 18
      if (!distance || Math.abs(offset) >= 1) continue
      const push = drop.push * (1 - offset * offset) ** 2 / distance
      vx += dx * push
      vy += dy * push
    }
    // combine opposing currents before limiting the drift from repeated taps
    const speed = 72 / Math.max(1, Math.hypot(vx, vy))
    return { x: vx * speed, y: vy * speed }
  }

  return { columns, rows, spacing, values, tap, update, currentAt }
}

function shade(values: Float32Array, pixels: Uint8ClampedArray, night: boolean) {
  const crest = night ? [160, 222, 255, 62] : [255, 255, 255, 112]
  const trough = night ? [0, 8, 28, 100] : [24, 103, 158, 44]
  for (let i = 0; i < values.length; i++) {
    const height = values[i], p = i * 4
    if (height === 0) {
      pixels[p + 3] = 0
      continue
    }
    const color = height > 0 ? crest : trough
    pixels[p] = color[0]
    pixels[p + 1] = color[1]
    pixels[p + 2] = color[2]
    const strength = Math.abs(height)
    pixels[p + 3] = color[3] * strength / (0.56 + strength)
  }
}

export function createRippleLayer(width: number, height: number) {
  const field = createRippleField(width, height)
  const buffer = document.createElement("canvas")
  buffer.width = field.columns
  buffer.height = field.rows
  const context = buffer.getContext("2d")
  if (!context) return null
  const frame = context.createImageData(field.columns, field.rows)

  return {
    tap: field.tap,
    update: field.update,
    currentAt: field.currentAt,
    draw(ctx: CanvasRenderingContext2D, night: boolean) {
      shade(field.values, frame.data, night)
      context.putImageData(frame, 0, 0)
      ctx.drawImage(buffer, 0, 0, field.columns * field.spacing, field.rows * field.spacing)
    },
  }
}
