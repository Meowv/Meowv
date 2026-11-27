<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Lock screen.
 *
 * Visual values from `LockScreen.tsx` (`tokens.md` §5): 96/120/140px extralight clock with
 * `tabular-nums`, 20/24/28px light date, a 0.4 black scrim over the wallpaper, and a chevron that
 * bobs 8px on a 2s loop above the hint.
 *
 * Interactions, both from the original: click anywhere, or swipe up. The swipe is a real gesture
 * (pointer travel > 40px upward), not a decorative animation, so a trackpad flick unlocks it.
 */

const props = defineProps<{
  wallpaperUrl: string | null
  language: string
  hint: string
  /** Web build must state that this is an in-app overlay, not a system-level lock. */
  webNotice: string
}>()

const emit = defineEmits<{
  (event: 'unlock'): void
}>()

const surface = ref<HTMLElement | null>(null)
const now = ref(new Date())
const dragOffset = ref(0)
const leaving = ref(false)

let tick: ReturnType<typeof setInterval> | null = null
let exitFallback: ReturnType<typeof setTimeout> | undefined
let gesture: { pointerId: number; startY: number } | null = null
let trigger: HTMLElement | null = null

const SWIPE_THRESHOLD = 40

const clock = computed(() => {
  const hours = String(now.value.getHours()).padStart(2, '0')
  const minutes = String(now.value.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
})

const dateText = computed(() => {
  const locale = props.language.startsWith('zh') ? 'zh-CN' : 'en-US'
  return new Intl.DateTimeFormat(locale, {
    month: locale === 'zh-CN' ? 'long' : 'short',
    day: 'numeric',
    weekday: 'long',
  }).format(now.value)
})

function unlock(): void {
  if (leaving.value) return
  leaving.value = true
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    emit('unlock')
  } else {
    // Keep the overlay mounted until its exit animation finishes.
    exitFallback = setTimeout(() => emit('unlock'), 600)
  }
}

function onAnimationEnd(event: AnimationEvent): void {
  if (!leaving.value || !event.animationName.startsWith('studio-lock-out')) return
  clearTimeout(exitFallback)
  emit('unlock')
}

function onPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0 || gesture) return
  gesture = { pointerId: event.pointerId, startY: event.clientY }
  dragOffset.value = 0
  surface.value?.setPointerCapture(event.pointerId)
}

function onPointerMove(event: PointerEvent): void {
  if (gesture?.pointerId !== event.pointerId) return
  dragOffset.value = Math.min(0, event.clientY - gesture.startY)
}

function onPointerCancel(event: PointerEvent): void {
  if (gesture?.pointerId !== event.pointerId) return
  gesture = null
  dragOffset.value = 0
}

function onPointerUp(event: PointerEvent): void {
  if (gesture?.pointerId !== event.pointerId) return
  const travelled = gesture.startY - event.clientY
  onPointerCancel(event)
  if (travelled >= SWIPE_THRESHOLD) unlock()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing) return
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
    event.preventDefault()
    unlock()
  }
}

onMounted(() => {
  trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null
  surface.value?.focus({ preventScroll: true })
  tick = setInterval(() => {
    now.value = new Date()
  }, 1000)
})

onBeforeUnmount(() => {
  if (tick !== null) clearInterval(tick)
  clearTimeout(exitFallback)
  if (leaving.value && trigger?.isConnected) trigger.focus({ preventScroll: true })
})
</script>

<template>
  <div
    ref="surface"
    data-lock-screen
    class="fixed inset-0 z-[500] touch-none select-none overflow-hidden focus:outline-none"
    :class="leaving ? 'studio-lock-leaving' : 'studio-lock-entering'"
    :style="{ transform: dragOffset ? `translateY(${dragOffset}px)` : undefined }"
    role="button"
    tabindex="0"
    :aria-label="hint"
    @click="unlock"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture.self="onPointerCancel"
    @keydown="onKeydown"
    @animationend.self="onAnimationEnd"
  >
    <div
      class="absolute inset-0 bg-cover bg-center"
      :class="wallpaperUrl ? '' : 'bg-gray-900'"
      :style="wallpaperUrl ? { backgroundImage: `url(${wallpaperUrl})` } : undefined"
    />
    <div class="absolute inset-0 bg-black/40" />

    <div class="relative flex h-full w-full flex-col items-center justify-center">
      <p
        class="text-[96px] font-extralight leading-none tracking-tight tabular-nums text-white sm:text-[120px] md:text-[140px]"
        style="text-shadow: 0 4px 30px rgba(0, 0, 0, 0.3)"
      >
        {{ clock }}
      </p>
      <p
        class="mt-2 text-[20px] font-light tracking-wide text-white/80 sm:text-[24px] md:text-[28px]"
        style="text-shadow: 0 2px 15px rgba(0, 0, 0, 0.3)"
      >
        {{ dateText }}
      </p>
    </div>

    <div class="absolute inset-x-0 bottom-16 flex flex-col items-center gap-2 md:bottom-20">
      <svg
        class="studio-lock-chevron text-white/50"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m18 15-6-6-6 6" />
      </svg>
      <span class="text-[13px] font-light tracking-wider text-white/40">{{ hint }}</span>
      <span class="max-w-[420px] px-4 text-center text-[10px] leading-snug text-white/25">{{ webNotice }}</span>
    </div>
  </div>
</template>

<style scoped>
.studio-lock-entering {
  animation: studio-lock-in 0.5s cubic-bezier(0.25, 1, 0.5, 1);
}

.studio-lock-leaving {
  animation: studio-lock-out 0.5s cubic-bezier(0.25, 1, 0.5, 1) forwards;
}

.studio-lock-chevron {
  animation: studio-chevron 2s ease-in-out infinite;
}

@keyframes studio-lock-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes studio-lock-out {
  from {
    opacity: 1;
    transform: translateY(0);
  }
  to {
    opacity: 0;
    transform: translateY(-100%);
  }
}

@keyframes studio-chevron {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-8px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .studio-lock-entering,
  .studio-lock-leaving,
  .studio-lock-chevron {
    animation: none;
  }
}
</style>
