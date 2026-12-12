const singaporeClock = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Singapore", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
})

const DAY_MS = 86_400_000

// Singapore uses UTC+8 throughout the year.
export function singaporeDay(now = Date.now()) {
  return Math.floor((now + 8 * 3_600_000) / DAY_MS)
}

export function untilSingaporeMidnight(now = Date.now()) {
  return (singaporeDay(now) + 1) * DAY_MS - 8 * 3_600_000 - now
}

export function getSgtHour(date = new Date()): number {
  const parts = singaporeClock.formatToParts(date)
  return Number(parts.find(part => part.type === "hour")?.value) + Number(parts.find(part => part.type === "minute")?.value) / 60
}
