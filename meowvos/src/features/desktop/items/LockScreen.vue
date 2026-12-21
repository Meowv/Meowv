<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * 锁屏。
 *
 * 壁纸和遮罩固定，仅日期、时钟和头像随手势移动。
 * 点击、上滑或键盘均可解锁。
 * 底部不放提示图标；开启「锁屏显示头像」后显示圆形头像，开启「锁屏显示名字」后在其下方显示名字。
 */

const props = defineProps<{
  wallpaperUrl?: string | null;
  sharedWallpaper?: boolean;
  language: string;
  /** 无障碍标签，不在页面上显示。 */
  unlockLabel: string;
  /** 已登录且开启「锁屏显示头像」时传入；游客或关闭时为 null。 */
  avatarUrl?: string | null;
  /** 开启「锁屏显示名字」且设置过名字时传入；否则为 null。 */
  name?: string | null;
  /** 设置页选定的时区；空值表示跟随系统。 */
  timeZone?: string | null;
}>();

const emit = defineEmits<{
  (event: 'unlock'): void;
}>();

const surface = ref<HTMLElement | null>(null);
const now = ref(new Date());
const dragOffset = ref(0);
const leaving = ref(false);

let tick: ReturnType<typeof setInterval> | null = null;
let exitFallback: ReturnType<typeof setTimeout> | undefined;
let gesture: { pointerId: number; startY: number } | null = null;

const SWIPE_THRESHOLD = 40;

const timeParts = computed(() => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    ...(props.timeZone ? { timeZone: props.timeZone } : {}),
  }).formatToParts(now.value);
  const read = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? '';
  return {
    // `hour12: false` 在午夜可能给出 24；时钟只需 00。
    hours: String(Number(read('hour')) % 24).padStart(2, '0'),
    minutes: read('minute').padStart(2, '0'),
  };
});

const dateText = computed(() => {
  const locale = props.language.startsWith('zh') ? 'zh-CN' : 'en-US';
  return new Intl.DateTimeFormat(locale, {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    ...(props.timeZone ? { timeZone: props.timeZone } : {}),
  }).format(now.value);
});

function unlock(): void {
  if (leaving.value) return;
  leaving.value = true;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    emit('unlock');
  } else {
    // 退场动画结束前保持浮层挂载。
    exitFallback = setTimeout(() => emit('unlock'), 600);
  }
}

function onAnimationEnd(event: AnimationEvent): void {
  if (!leaving.value || !event.animationName.startsWith('meowv-os-lock-out')) return;
  clearTimeout(exitFallback);
  emit('unlock');
}

function onPointerDown(event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0 || gesture) return;
  gesture = { pointerId: event.pointerId, startY: event.clientY };
  dragOffset.value = 0;
  surface.value?.setPointerCapture(event.pointerId);
}

function onPointerMove(event: PointerEvent): void {
  if (gesture?.pointerId !== event.pointerId) return;
  dragOffset.value = Math.min(0, event.clientY - gesture.startY);
}

function onPointerCancel(event: PointerEvent): void {
  if (gesture?.pointerId !== event.pointerId) return;
  gesture = null;
  dragOffset.value = 0;
}

function onPointerUp(event: PointerEvent): void {
  if (gesture?.pointerId !== event.pointerId) return;
  const travelled = gesture.startY - event.clientY;
  gesture = null;
  if (travelled >= SWIPE_THRESHOLD) {
    dragOffset.value = -travelled;
    unlock();
  } else {
    dragOffset.value = 0;
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.repeat) return;
  if (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape') {
    event.preventDefault();
    unlock();
  }
}

onMounted(() => {
  surface.value?.focus({ preventScroll: true });
  tick = setInterval(() => {
    now.value = new Date();
  }, 1000);
});

onBeforeUnmount(() => {
  if (tick !== null) clearInterval(tick);
  clearTimeout(exitFallback);
});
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
    <div
      class="meowv-os-lock-scrim absolute inset-0"
      :class="{ 'has-profile': avatarUrl || name }"
    />

    <div
      class="meowv-os-lock-content pointer-events-none absolute inset-0"
      :class="leaving ? 'meowv-os-lock-leaving' : 'meowv-os-lock-entering'"
      :style="{ '--meowv-os-lock-offset': `${dragOffset}px` }"
      @animationend.self="onAnimationEnd"
    >
      <div class="meowv-os-lock-clock absolute inset-x-0 text-center">
        <p class="meowv-os-lock-date font-medium tracking-wide">
          {{ dateText }}
        </p>
        <p class="meowv-os-lock-time mt-2 font-bold leading-none tracking-tight tabular-nums">
          {{ timeParts.hours }}<span class="meowv-os-lock-colon">:</span>{{ timeParts.minutes }}
        </p>
      </div>
      <div
        v-if="avatarUrl || name"
        class="meowv-os-lock-profile absolute inset-x-0 flex flex-col items-center gap-2 px-6"
      >
        <img
          v-if="avatarUrl"
          :src="avatarUrl"
          alt=""
          class="meowv-os-lock-avatar rounded-full object-cover"
        />
        <p
          v-if="name"
          class="meowv-os-lock-name max-w-full truncate text-[20px] font-semibold sm:text-[22px]"
        >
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
  animation: meowv-os-lock-out 360ms var(--system-overlay-ease) forwards;
}

/* 上下局部压暗，保留壁纸中间的原色。 */
.meowv-os-lock-scrim {
  background:
    var(--profile-shade, none),
    linear-gradient(to bottom, rgb(6 14 28 / 68%), rgb(6 14 28 / 61%) 38%, rgb(6 14 28 / 8%) 68%);
}

.meowv-os-lock-scrim.has-profile {
  --profile-shade: linear-gradient(to top, rgb(6 14 28 / 64%) 13%, transparent 38%);
}

.meowv-os-lock-clock {
  top: max(env(safe-area-inset-top), min(8dvh, 68px));
}

.meowv-os-lock-date,
.meowv-os-lock-name {
  color: white;
  text-shadow:
    0 1px 3px rgb(0 0 0 / 36%),
    0 3px 18px rgb(0 0 0 / 22%);
}

.meowv-os-lock-date {
  font-size: clamp(16px, min(5vw, 4dvh), 24px);
}

.meowv-os-lock-time {
  width: fit-content;
  margin-inline: auto;
  font-size: min(27vw, 22dvh, 148px);
  color: white;
  filter: drop-shadow(0 4px 12px rgb(0 8 24 / 24%));
}

@supports (background-clip: text) or (-webkit-background-clip: text) {
  .meowv-os-lock-time {
    background:
      linear-gradient(168deg, rgb(255 255 255 / 40%), transparent 52%),
      linear-gradient(
        180deg,
        white 8%,
        rgb(244 251 255 / 85%) 40%,
        rgb(218 236 255 / 75%) 69%,
        rgb(255 255 255 / 96%) 93%
      );
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
    -webkit-text-stroke: 1px rgb(255 255 255 / 58%);
  }
}

/* 冒号字形按小写 x-height 排布，放大的等宽数字视觉中心更高，单独上移对齐。 */
.meowv-os-lock-colon {
  position: relative;
  top: -0.16em;
}

.meowv-os-lock-profile {
  bottom: 0;
  padding-bottom: max(env(safe-area-inset-bottom), min(9dvh, 80px));
}

.meowv-os-lock-avatar {
  width: min(72px, 14dvh);
  aspect-ratio: 1;
  box-shadow:
    0 0 0 1px rgb(255 255 255 / 76%),
    0 0 0 4px rgb(255 255 255 / 22%),
    0 8px 24px rgb(0 0 0 / 32%);
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active) {
  .meowv-os-lock-scrim {
    background: var(--surface);
  }
  .meowv-os-lock-time,
  .meowv-os-lock-name,
  .meowv-os-lock-date {
    background: none;
    color: var(--text);
    -webkit-text-stroke: 0;
    filter: none;
    text-shadow: none;
  }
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
    transform: translateY(calc(var(--meowv-os-lock-offset, 0px) - 12dvh)) scale(1.035);
  }
}

@media (prefers-reduced-motion: reduce) {
  .meowv-os-lock-entering,
  .meowv-os-lock-leaving {
    animation: none;
  }
}
</style>
