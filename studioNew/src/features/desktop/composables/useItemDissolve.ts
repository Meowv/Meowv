import { onBeforeUnmount, onMounted, type Ref } from 'vue'

const DURATION_MS = 360
const PARTICLE_COUNT = 120
const MAX_BURSTS = 4
const SAMPLE_SIZE = 32
const PADDING = 48
const TILE_COLUMNS = 12
const TILE_ROWS = PARTICLE_COUNT / TILE_COLUMNS

interface Seed {
  x: number
  y: number
  color: string
}

interface Particle extends Seed {
  vx: number
  vy: number
  size: number
  delay: number
}

interface Burst {
  context: CanvasRenderingContext2D
  width: number
  height: number
  particles: Particle[]
  start: number
}

function sampleIcon(tile: HTMLElement): Seed[] {
  const image = tile.querySelector('img')
  if (!image?.complete || !image.naturalWidth || !image.naturalHeight) return []

  try {
    const url = new URL(image.currentSrc || image.src, document.baseURI)
    if (url.origin !== location.origin && url.protocol !== 'data:') return []

    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = SAMPLE_SIZE
    const context = canvas.getContext('2d')
    if (!context) return []

    const scale = SAMPLE_SIZE / Math.max(image.naturalWidth, image.naturalHeight)
    const width = image.naturalWidth * scale
    const height = image.naturalHeight * scale
    context.drawImage(image, (SAMPLE_SIZE - width) / 2, (SAMPLE_SIZE - height) / 2, width, height)
    const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE)
    const pixels: Seed[] = []
    for (let y = 0; y < SAMPLE_SIZE; y += 1) {
      for (let x = 0; x < SAMPLE_SIZE; x += 1) {
        const i = (y * SAMPLE_SIZE + x) * 4
        if (data[i + 3]! < 96) continue
        pixels.push({
          x: 0.5 + ((x + 0.5) / SAMPLE_SIZE - 0.5) * 0.78,
          y: 0.5 + ((y + 0.5) / SAMPLE_SIZE - 0.5) * 0.78,
          color: `rgb(${data[i]} ${data[i + 1]} ${data[i + 2]})`,
        })
      }
    }
    return Array.from({ length: Math.min(pixels.length, PARTICLE_COUNT) }, (_, i) =>
      pixels[Math.floor(i * Math.max(1, pixels.length / PARTICLE_COUNT))]!,
    )
  } catch {
    // 外链或不可采样的图片沿用字母磁贴配色。
    return []
  }
}

function makeParticles(tile: HTMLElement, color: string, source: 'icon' | 'tile'): Particle[] {
  const sampled = source === 'icon' ? sampleIcon(tile) : []
  const seeds = sampled.length > 0 ? sampled : Array.from({ length: PARTICLE_COUNT }, (_, index) => {
    if (source === 'tile') {
      // 在整个磁贴上分布粒子，避免误用文件夹缩略图或组件内容中的首张图片。
      return {
        x: 0.06 + 0.88 * ((index % TILE_COLUMNS + Math.random()) / TILE_COLUMNS),
        y: 0.06 + 0.88 * ((Math.floor(index / TILE_COLUMNS) + Math.random()) / TILE_ROWS),
        color,
      }
    }
    const angle = index * 2.399963
    const radius = 0.4 * Math.sqrt((index + 0.5) / PARTICLE_COUNT)
    return { x: 0.5 + Math.cos(angle) * radius, y: 0.5 + Math.sin(angle) * radius, color }
  })

  return seeds.map((seed) => ({
    ...seed,
    vx: (seed.x - 0.5) * 48 + (Math.random() - 0.3) * 22,
    vy: (seed.y - 0.5) * 38 + (Math.random() - 0.6) * 16,
    size: 1.5 + Math.random() * 2,
    delay: Math.random() * 0.16,
  }))
}

/** 删除已提交后，在磁贴原位播放一次。所有画布共用同一帧循环。 */
export function useItemDissolve(layer: Ref<HTMLElement | null>) {
  const bursts = new Map<string, Burst>()
  let frame: number | null = null
  let motion: MediaQueryList | undefined

  function remove(id: string): void {
    bursts.get(id)?.context.canvas.remove()
    bursts.delete(id)
    if (bursts.size === 0 && frame !== null) {
      cancelAnimationFrame(frame)
      frame = null
    }
  }

  function clear(): void {
    for (const id of bursts.keys()) remove(id)
  }

  function removeRestored(items: ReadonlyMap<string, unknown>): void {
    for (const id of bursts.keys()) {
      if (items.has(id)) remove(id)
    }
  }

  function paint(now: number): void {
    frame = null
    for (const [id, burst] of bursts) {
      const progress = (now - burst.start) / DURATION_MS
      if (progress >= 1) {
        remove(id)
        continue
      }
      const { context, width, height, particles } = burst
      context.clearRect(0, 0, width + PADDING * 2, height + PADDING * 2)
      for (const p of particles) {
        const elapsed = Math.max(0, (progress - p.delay) / (1 - p.delay))
        const distance = elapsed * (2 - elapsed)
        const size = p.size * (1 - elapsed * 0.55)
        context.globalAlpha = (1 - elapsed) ** 1.6
        context.fillStyle = p.color
        context.fillRect(
          PADDING + p.x * width + p.vx * distance,
          PADDING + p.y * height + p.vy * distance + 14 * elapsed ** 2,
          size,
          size,
        )
      }
    }
    if (bursts.size > 0) frame = requestAnimationFrame(paint)
  }

  function play(id: string, tile: HTMLElement, color: string, source: 'icon' | 'tile' = 'icon'): void {
    const surface = layer.value
    if (!surface || document.hidden || motion?.matches) return
    const bounds = surface.getBoundingClientRect()
    const rect = tile.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0 || rect.right <= bounds.left || rect.left >= bounds.right
      || rect.bottom <= bounds.top || rect.top >= bounds.bottom) return

    const canvas = document.createElement('canvas')
    const width = Math.ceil(rect.width + PADDING * 2)
    const height = Math.ceil(rect.height + PADDING * 2)
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    canvas.width = Math.ceil(width * ratio)
    canvas.height = Math.ceil(height * ratio)
    const context = canvas.getContext('2d')
    if (!context) return
    context.scale(ratio, ratio)
    Object.assign(canvas.style, {
      position: 'absolute',
      left: `${rect.left - bounds.left - PADDING}px`,
      top: `${rect.top - bounds.top - PADDING}px`,
      width: `${width}px`,
      height: `${height}px`,
    })

    remove(id)
    const oldest = bursts.keys().next().value
    if (bursts.size >= MAX_BURSTS && oldest !== undefined) remove(oldest)

    const particles = makeParticles(tile, color, source)
    surface.append(canvas)
    bursts.set(id, { context, width: rect.width, height: rect.height, particles, start: performance.now() })
    if (frame === null) frame = requestAnimationFrame(paint)
  }

  function onVisibilityChange(): void {
    if (document.hidden) clear()
  }

  onMounted(() => {
    motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    motion?.addEventListener('change', clear)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('resize', clear)
  })

  onBeforeUnmount(() => {
    motion?.removeEventListener('change', clear)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('resize', clear)
    clear()
  })

  return { play, clear, removeRestored }
}
