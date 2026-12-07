const profiles = [
  [42, 72, 18, 5, 38, 0, 0],
  [68, 112, 34, 9, 64, 0, 0],
  [112, 176, 56, 14, 98, 0, 0],
  [164, 240, 84, 20, 138, 0, 0],
  [210, 300, 110, 26, 165, 620, 0],
  [240, 330, 120, 32, 190, 620, 0],
  [260, 350, 130, 40, 60, 620, 300],
  [280, 380, 150, 48, 80, 700, 320],
] as const
const palette = ['#f43f5e', '#f59e0b', '#22c55e', '#06b6d4', '#8b5cf6', '#ec4899', '#fbbf24']
const BEAT = 500
const signed = (max: number) => (Math.random() * 2 - 1) * max
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))

interface Card {
  el: HTMLElement
  x: number
  y: number
  w: number
  h: number
  dx: number
  dy: number
  vx: number
  vy: number
  phase: number
  spin: number
  trail: [number, number][]
}
interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  color: string
  star: boolean
}

export function startCarnival(area: HTMLElement, startLevel: number) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const canvas = document.createElement('canvas')
  canvas.className = 'note-carnival-fx'
  canvas.setAttribute('aria-hidden', 'true')
  area.append(canvas)
  const context = canvas.getContext('2d')
  let cards: Card[] = []
  const particles: Particle[] = []
  let level = startLevel
  let frame = 0
  let previous = 0
  let lastBeat = -1
  let lastImpulse = 0
  let width = 1
  let height = 1
  let left = 0
  let top = 0
  let audio: AudioContext | undefined
  let beatOrigin = performance.now()
  const voices = new Set<OscillatorNode>()
  let stopped = false

  function burst(x: number, y: number, count: number) {
    for (let i = 0; i < count && particles.length < 150; i++)
      particles.push({
        x,
        y,
        vx: signed(230),
        vy: -80 - Math.random() * 160,
        life: 0.65 + Math.random() * 0.7,
        color: palette[i % palette.length]!,
        star: i % 3 === 0,
      })
  }

  function size() {
    const ratio = Math.min(2, devicePixelRatio || 1)
    left = area.scrollLeft
    top = area.scrollTop
    canvas.style.left = left + 'px'
    canvas.style.top = top + 'px'
    width = area.clientWidth
    height = area.clientHeight
    canvas.width = width * ratio
    canvas.height = height * ratio
    context?.setTransform(ratio, 0, 0, ratio, 0, 0)
    cards.forEach((card) => {
      card.x = card.el.offsetLeft - left
      card.y = card.el.offsetTop - top
    })
  }
  function launchCards() {
    const initialSpeed = profiles[level - 1]?.[0] ?? profiles[0][0]
    cards.forEach((card) => card.el.style.removeProperty('transform'))
    cards = [...area.querySelectorAll<HTMLElement>('[data-note-card]')]
      .filter(
        (el) =>
          el.offsetLeft + el.offsetWidth > left &&
          el.offsetLeft < left + width &&
          el.offsetTop + el.offsetHeight > top &&
          el.offsetTop < top + height,
      )
      .slice(0, 36)
      .map((el) => ({
        el,
        x: el.offsetLeft - left,
        y: el.offsetTop - top,
        w: el.offsetWidth,
        h: el.offsetHeight,
        dx: 0,
        dy: 0,
        vx: signed(initialSpeed),
        vy: signed(initialSpeed),
        phase: Math.random() * Math.PI * 2,
        spin: signed(1),
        trail: [],
      }))
  }
  const observer = new ResizeObserver(() => {
    size()
    launchCards()
  })

  function tone(beat: number) {
    if (!audio || audio.state !== 'running') return
    const start = audio.currentTime
    const voice = audio.createOscillator()
    const gain = audio.createGain()
    voice.type = beat % 4 === 0 ? 'triangle' : 'sine'
    voice.frequency.setValueAtTime(beat % 4 === 0 ? 131 : beat % 2 ? 392 : 294, start)
    gain.gain.setValueAtTime(0.09, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.14)
    voice.connect(gain).connect(audio.destination)
    voices.add(voice)
    voice.onended = () => {
      voices.delete(voice)
      voice.disconnect()
      gain.disconnect()
    }
    voice.start()
    voice.stop(start + 0.15)
  }

  function mute() {
    voices.forEach((voice) => voice.stop())
    voices.clear()
    if (audio) void audio.close().catch(() => undefined)
    audio = undefined
  }

  function updateParticles(dt: number) {
    if (!context) return
    context.clearRect(0, 0, width, height)
    for (const card of cards) {
      card.trail.forEach(([x, y], index) => {
        context.globalAlpha = (index / card.trail.length) * 0.45
        context.fillStyle = '#edaf55'
        context.fillRect(x, y, 4, 4)
      })
    }
    for (let index = particles.length - 1; index >= 0; index--) {
      const particle = particles[index]!
      particle.life -= dt
      if (particle.life <= 0) {
        particles.splice(index, 1)
        continue
      }
      particle.vy += 200 * dt
      particle.x += particle.vx * dt
      particle.y += particle.vy * dt
      context.globalAlpha = Math.min(particle.life, 1)
      context.fillStyle = particle.color
      if (particle.star) {
        context.font = '16px system-ui'
        context.fillText('✦', particle.x, particle.y)
      } else context.fillRect(particle.x, particle.y, 5, 3)
    }
    context.globalAlpha = 1
  }

  function tick(now: number) {
    if (stopped) return
    const dt = Math.min(0.032, (now - (previous || now)) / 1000)
    previous = now
    const [, maxSpeed, impulse, tilt, bob, repulsion, attraction] =
      profiles[level - 1] ?? profiles[0]
    const beat = Math.floor((now - beatOrigin) / BEAT)
    if (beat !== lastBeat) {
      if (audio) tone(beat)
      if (level >= 5 && beat % 2 === 0) burst(Math.random() * width, height * 0.5, level * 2)
      lastBeat = beat
    }
    const pulse = now - lastImpulse > 410
    if (pulse) lastImpulse = now
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]!
      if (pulse) {
        card.vx += signed(impulse)
        card.vy += signed(impulse)
      }
      card.vy += Math.sin(now * 0.007 + card.phase) * bob * dt
      const x = card.x + card.dx
      const y = card.y + card.dy
      if (attraction) {
        const tx = width * (0.5 + Math.cos(now * 0.001) * 0.27) - x - card.w / 2
        const ty = height * (0.5 + Math.sin(now * 0.001) * 0.25) - y - card.h / 2
        const distance = Math.max(1, Math.hypot(tx, ty))
        card.vx += (tx / distance) * attraction * dt
        card.vy += (ty / distance) * attraction * dt
      }
      if (repulsion)
        for (let j = i + 1; j < cards.length; j++) {
          const other = cards[j]!
          const dx = x + card.w / 2 - other.x - other.dx - other.w / 2
          const dy = y + card.h / 2 - other.y - other.dy - other.h / 2
          const distance = Math.hypot(dx, dy)
          if (distance < 1 || distance > 130) continue
          const force = ((1 - distance / 130) * repulsion * dt) / distance
          card.vx += dx * force
          other.vx -= dx * force
          card.vy += dy * force
          other.vy -= dy * force
        }
      const maxX = Math.max(0, width - card.w)
      const maxY = Math.max(0, height - card.h)
      const nextX = x + clamp(card.vx, -maxSpeed, maxSpeed) * dt
      const nextY = y + clamp(card.vy, -maxSpeed, maxSpeed) * dt
      if (nextX < 0 || nextX > maxX) card.vx *= -1
      if (nextY < 0 || nextY > maxY) card.vy *= -1
      card.dx = clamp(nextX, 0, maxX) - card.x
      card.dy = clamp(nextY, 0, maxY) - card.y
      const bounce = level >= 6 ? Math.abs(Math.sin(((now - beatOrigin) / BEAT) * Math.PI)) * 14 : 0
      const rotation = Math.sin(now * 0.003 + card.phase) * tilt * card.spin
      const scale = 1 + bounce * 0.003
      card.el.style.transform = `translate3d(${card.dx}px,${card.dy - bounce}px,0) rotate(${rotation}deg) scale(${scale})`
      if (level === 8) {
        card.trail.push([card.x + card.dx + card.w / 2, card.y + card.dy + card.h / 2])
        if (card.trail.length > 12) card.trail.shift()
      } else card.trail.length = 0
    }
    updateParticles(dt)
    frame = requestAnimationFrame(tick)
  }

  function stop() {
    stopped = true
    cancelAnimationFrame(frame)
    observer.disconnect()
    area.removeEventListener('scroll', size)
    motion.removeEventListener('change', stop)
    cards.forEach((card) => card.el.style.removeProperty('transform'))
    cards = []
    particles.length = 0
    canvas.remove()
    mute()
  }

  if (!motion.matches) {
    size()
    launchCards()
    observer.observe(area)
    area.addEventListener('scroll', size, { passive: true })
    motion.addEventListener('change', stop)
    burst(width / 2, height * 0.6, 48)
    frame = requestAnimationFrame(tick)
  }
  return {
    setLevel(next: number) {
      level = clamp(next, 1, profiles.length)
    },
    sound(enabled: boolean) {
      if (!enabled) {
        mute()
        return
      }
      if (stopped || motion.matches || audio || !window.AudioContext) return
      audio = new AudioContext()
      beatOrigin = performance.now()
      lastBeat = -1
      void audio.resume().catch(mute)
    },
    stop,
  }
}
