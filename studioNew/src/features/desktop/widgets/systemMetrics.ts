import type { BrowserSystemSnapshot, ProcessorTime } from '@/core/platform/browser'

export function cpuPercent(current: ProcessorTime[], previous: ProcessorTime[] | undefined): number | null {
  if (!previous || current.length !== previous.length) return null
  let total = 0
  let idle = 0
  for (const [index, processor] of current.entries()) {
    const before = previous[index]!
    const totalDelta = processor.total - before.total
    const idleDelta = processor.idle - before.idle
    if (!Number.isFinite(totalDelta) || !Number.isFinite(idleDelta) ||
      totalDelta < 0 || idleDelta < 0 || idleDelta > totalDelta) return null
    total += totalDelta
    idle += idleDelta
  }
  return total > 0 ? Math.round((1 - idle / total) * 100) : null
}

export function memoryPercent({ capacity, availableCapacity }: BrowserSystemSnapshot): number | null {
  if (!Number.isFinite(capacity) || capacity <= 0 || !Number.isFinite(availableCapacity) ||
    availableCapacity < 0 || availableCapacity > capacity) return null
  return Math.round((1 - availableCapacity / capacity) * 100)
}
