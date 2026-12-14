<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 锁屏。
 *
 * 顶部日期在上、加粗时钟在下（96/120/140px，`tabular-nums`），文字用柔和光晕
 * 营造毛玻璃质感、不绘制背景框；壁纸和遮罩固定，仅日期、时钟和头像随手势移动。
 * 两种解锁交互均沿用原实现：点击任意位置，或向上滑动。
 * 滑动是真实手势（指针向上移动 > 40px），不是装饰动画，触控板轻扫也能解锁。
 * 底部不放提示图标；开启「锁屏显示头像」后显示圆形头像，开启「锁屏显示名字」后在其下方显示名字。
 */

const props = defineProps<{
  wallpaperUrl?: string | null
  sharedWallpaper?: boolean
  language: string
  /** 无障碍标签，不在页面上显示。 */
  unlockLabel: string
  /** 已登录且开启「锁屏显示头像」时传入；游客或关闭时为 null。 */
  avatarUrl?: string | null
  /** 开启「锁屏显示名字」且设置过名字时传入；否则为 null。 */
  name?: string | null
  /** 设置页选定的时区；空值表示跟随系统。 */
  timeZone?: string | null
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

const SWIPE_THRESHOLD = 40

const timeParts = computed(() => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(props.timeZone ? { timeZone: props.timeZone } : {}),
  }).formatToParts(now.value)
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find(part => part.type === type)?.value ?? ''
  return {
    // `hour12: false` 在午夜可能给出 24；时钟只需 00。
    hours: String(Number(read('hour')) % 24).padStart(2, '0'),
    minutes: read('minute').padStart(2, '0'),
  }
})

const dateText = computed(() => {
  const locale = props.language.startsWith('zh') ? 'zh-CN' : 'en-US'
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    ...(props.timeZone ? { timeZone: props.timeZone } : {}),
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
  if (!leaving.value || !event.animationName.startsWith('meowv-os-lock-out')) return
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
  gesture = null
  if (travelled >= SWIPE_THRESHOLD) {
    dragOffset.value = -travelled
    unlock()
  } else {
    dragOffset.value = 0
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.repeat) return
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
    event.preventDefault()
    unlock()
  }
}

onMounted(() => {
  surface.value?.focus({ preventScroll: true })
  tick = setInterval(() => {
    now.value = new Date()
  }, 1000)
})

onBeforeUnmount(() => {
  if (tick !== null) clearInterval(tick)
  clearTimeout(exitFallback)
})
</script>

<template>
  <div
    ref="surface"
    data-lock-screen
    class="fixed inset-0 z-[660] touch-none select-none overflow-hidden focus:outline-none"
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
  >
    <div
      v-if="!sharedWallpaper"
      class="absolute inset-0 bg-[var(--bg)] bg-cover bg-center"
      :style="wallpaperUrl ? { backgroundImage: `url(${wallpaperUrl})` } : undefined"
    />
    <div class="meowv-os-lock-scrim absolute inset-0" />

    <div
      class="meowv-os-lock-content pointer-events-none absolute inset-0"
      :class="leaving ? 'meowv-os-lock-leaving' : 'meowv-os-lock-entering'"
      :style="{ '--meowv-os-lock-offset': `${dragOffset}px` }"
      @animationend.self="onAnimationEnd"
    >
      <div class="absolute inset-x-0 top-10 flex w-full flex-col items-center px-6 text-center md:top-14">
        <p class="meowv-os-lock-date w-full text-[20px] font-semibold tracking-wide sm:text-[24px] md:text-[28px]">
          {{ dateText }}
        </p>
        <p class="meowv-os-lock-time mt-1 w-full text-[96px] font-bold leading-none tracking-tight tabular-nums sm:text-[120px] md:text-[140px]">
          {{ timeParts.hours }}<span class="meowv-os-lock-colon">:</span>{{ timeParts.minutes }}
        </p>
      </div>
      <div class="absolute inset-x-0 bottom-16 flex flex-col items-center gap-3 px-6 md:bottom-20">
        <img
          v-if="avatarUrl"
          :src="avatarUrl"
          alt=""
          class="meowv-os-lock-avatar size-[72px] rounded-full object-cover"
        />
        <p v-if="name" class="meowv-os-lock-name max-w-full truncate text-[20px] font-semibold sm:text-[22px]">
          {{ name }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.meowv-os-lock-content {
  transform: translateY(var(--meowv-os-lock-offset, 0px));
}

.meowv-os-lock-entering {
  animation: meowv-os-lock-in 0.5s cubic-bezier(0.25, 1, 0.5, 1);
}

.meowv-os-lock-leaving {
  animation: meowv-os-lock-out 0.5s cubic-bezier(0.25, 1, 0.5, 1) forwards;
}

.meowv-os-lock-scrim { background: light-dark(rgb(235 240 248 / 72%), rgb(14 19 29 / 58%)); }

.meowv-os-lock-date {
  color: var(--text-secondary);
  text-shadow:
    0 2px 14px light-dark(rgb(13 20 32 / 10%), rgb(0 0 0 / 28%));
}

.meowv-os-lock-time {
  color: var(--text);
  text-shadow:
    0 4px 26px light-dark(rgb(13 20 32 / 12%), rgb(0 0 0 / 30%));
}

/* 冒号字形按小写 x-height 排布，放大的等宽数字视觉中心更高，单独上移对齐。 */
.meowv-os-lock-colon {
  position: relative;
  top: -0.16em;
}

/* 与个人资料页头像同尺寸（72px），只留一层柔和投影把图像从壁纸里托起来，不描边。 */
.meowv-os-lock-avatar {
  box-shadow: 0 8px 22px light-dark(rgb(13 20 32 / 18%), rgb(0 0 0 / 35%));
}

.meowv-os-lock-name {
  color: var(--text);
  text-shadow: 0 2px 14px light-dark(rgb(13 20 32 / 10%), rgb(0 0 0 / 28%));
}

@keyframes meowv-os-lock-in {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

@keyframes meowv-os-lock-out {
  from {
    opacity: 1;
    transform: translateY(var(--meowv-os-lock-offset, 0px));
  }
  to {
    opacity: 0;
    transform: translateY(-100%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .meowv-os-lock-entering,
  .meowv-os-lock-leaving {
    animation: none;
  }
}
</style>
