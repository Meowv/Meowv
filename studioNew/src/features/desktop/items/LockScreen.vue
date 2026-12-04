<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 锁屏。
 *
 * 顶部日期在上、加粗时钟在下（96/120/140px，`tabular-nums`），文字用柔和光晕
 * 营造毛玻璃质感、不绘制背景框；壁纸上保留 0.4 黑色遮罩，底部是 2s 周期上下浮动 8px 的箭头。
 * 两种解锁交互均沿用原实现：点击任意位置，或向上滑动。
 * 滑动是真实手势（指针向上移动 > 40px），不是装饰动画，触控板轻扫也能解锁。
 */

const props = defineProps<{
  wallpaperUrl: string | null
  language: string
  /** 无障碍标签，不在页面上显示。 */
  unlockLabel: string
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

const timeParts = computed(() => {
  const hours = String(now.value.getHours()).padStart(2, '0')
  const minutes = String(now.value.getMinutes()).padStart(2, '0')
  return { hours, minutes }
})

const dateText = computed(() => {
  const locale = props.language.startsWith('zh') ? 'zh-CN' : 'en-US'
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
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
    // 退场动画结束前保持浮层挂载。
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
    :aria-label="unlockLabel"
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

    <div
      class="pointer-events-none absolute inset-x-0 top-10 flex w-full flex-col items-center px-6 text-center md:top-14"
    >
      <p
        class="studio-lock-date w-full text-[20px] font-semibold tracking-wide sm:text-[24px] md:text-[28px]"
      >
        {{ dateText }}
      </p>
      <p
        class="studio-lock-time mt-1 w-full text-[96px] font-bold leading-none tracking-tight tabular-nums sm:text-[120px] md:text-[140px]"
      >
        {{ timeParts.hours }}<span class="studio-lock-colon">:</span>{{ timeParts.minutes }}
      </p>
    </div>

    <div class="absolute inset-x-0 bottom-16 flex justify-center md:bottom-20">
      <svg
        class="studio-lock-chevron text-white/50"
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path d="m18 15-6-6-6 6" />
      </svg>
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

.studio-lock-date {
  color: rgb(255 255 255 / 85%);
  text-shadow:
    0 2px 14px rgb(0 0 0 / 28%),
    0 0 24px rgb(255 255 255 / 15%);
}

.studio-lock-time {
  color: #fff;
  text-shadow:
    0 4px 26px rgb(0 0 0 / 30%),
    0 0 36px rgb(255 255 255 / 18%);
}

/* 冒号字形按小写 x-height 排布，放大的等宽数字视觉中心更高，单独上移对齐。 */
.studio-lock-colon {
  position: relative;
  top: -0.16em;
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
