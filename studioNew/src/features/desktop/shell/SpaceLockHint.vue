<script setup lang="ts">
import { UiIcon } from '@/shared/icons';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { SPACE_LOCK_HOLD_MS, SPACE_LOCK_SETTLE_MS, type SpaceLockPhase } from './spaceLock';

/**
 * 长按空格锁屏的进度提示：屏幕正中的圆环，不写任何文字。
 *
 * 进度由 rAF 直接写进 CSS 变量，不走响应式：桌面外壳的模板里挂着整页图标、
 * 窗口和程序坞，每帧触发一次重渲染代价太高。只有阶段切换才回到 Vue 的渲染路径。
 *
 * 入场动画（延迟浮现）挂在定位层，回退淡出挂在圆盘本体：两层分开，
 * 轻点一下就松手时不会因为撤掉入场动画而闪出一个不透明的圆盘。
 */

const props = defineProps<{
  phase: SpaceLockPhase;
}>();

const root = ref<HTMLElement | null>(null);
let frame = 0;
let startedAt = 0;

function paint(progress: number): void {
  root.value?.style.setProperty('--studio-space-lock-progress', String(progress));
}

function stop(): void {
  if (frame) cancelAnimationFrame(frame);
  frame = 0;
}

function run(): void {
  stop();
  startedAt = performance.now();
  paint(0);
  const step = (now: number) => {
    const progress = Math.min(1, (now - startedAt) / SPACE_LOCK_HOLD_MS);
    paint(progress);
    frame = progress < 1 ? requestAnimationFrame(step) : 0;
  };
  frame = requestAnimationFrame(step);
}

function apply(phase: SpaceLockPhase): void {
  if (phase === 'holding') {
    run();
    return;
  }
  stop();
  // `complete` 停在满格；`settling` 归零后由 CSS 过渡把圆环收回去。
  if (phase === 'complete') paint(1);
  else if (phase === 'settling') paint(0);
}

// post：先让 `data-phase` 落到 DOM 上，再改弧度，回退才会走过渡而不是瞬跳。
watch(() => props.phase, apply, { flush: 'post' });
onMounted(() => apply(props.phase));
onBeforeUnmount(stop);
</script>

<template>
  <div
    ref="root"
    class="studio-space-lock"
    :data-phase="phase"
    :style="{ '--studio-space-lock-settle': `${SPACE_LOCK_SETTLE_MS}ms` }"
    data-space-lock-hint
    aria-hidden="true"
  >
    <div class="studio-space-lock-disc">
      <svg class="studio-space-lock-ring" viewBox="0 0 96 96">
        <circle class="studio-space-lock-ring-track" cx="48" cy="48" r="43" pathLength="1" />
        <circle class="studio-space-lock-ring-fill" cx="48" cy="48" r="43" pathLength="1" />
      </svg>
      <UiIcon name="lock" :size="22" class="studio-space-lock-icon" />
    </div>
  </div>
</template>

<style scoped>
.studio-space-lock {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 600;
  transform: translate(-50%, -50%);
  pointer-events: none;
  /* 延迟 110ms 才浮现：轻点一下空格（例如拾取图标）不该闪出一个圆盘。 */
  animation: studio-space-lock-in 200ms cubic-bezier(0.22, 1, 0.36, 1) 110ms backwards;
}

.studio-space-lock-disc {
  position: relative;
  display: grid;
  width: 96px;
  height: 96px;
  place-items: center;
  border: 1px solid var(--studio-divider);
  border-radius: 50%;
  background: var(--glass-reflection), var(--studio-raised);
  /* 比窗口用的 `--panel-shadow` 收紧：96px 的圆盘撑不起 72px 的晕开。 */
  box-shadow: 0 12px 32px light-dark(rgb(22 39 64 / 22%), rgb(0 0 0 / 45%));
  -webkit-backdrop-filter: saturate(var(--glass-saturation)) blur(var(--glass-blur));
  backdrop-filter: saturate(var(--glass-saturation)) blur(var(--glass-blur));
  color: var(--text-secondary);
  transition: opacity var(--studio-space-lock-settle, 160ms) ease-out;
}

.studio-space-lock[data-phase='settling'] .studio-space-lock-disc {
  opacity: 0;
}

.studio-space-lock-ring {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  /* 从 12 点开始顺时针填充。 */
  transform: rotate(-90deg);
}

.studio-space-lock-ring-track,
.studio-space-lock-ring-fill {
  fill: none;
  stroke-width: 3.5;
}

.studio-space-lock-ring-track {
  stroke: var(--studio-control);
}

.studio-space-lock-ring-fill {
  stroke: var(--studio-accent);
  stroke-linecap: round;
  stroke-dasharray: 1;
  stroke-dashoffset: calc(1 - var(--studio-space-lock-progress, 0));
}

.studio-space-lock-icon {
  color: inherit;
  transition: color 120ms ease;
}

.studio-space-lock[data-phase='complete'] .studio-space-lock-icon {
  color: var(--studio-accent);
}

/* 只有回退时才给弧度加过渡：按住期间每帧写值，带过渡会拖影。 */
.studio-space-lock[data-phase='settling'] .studio-space-lock-ring-fill {
  transition: stroke-dashoffset var(--studio-space-lock-settle, 160ms) cubic-bezier(0.4, 0, 1, 1);
}

@keyframes studio-space-lock-in {
  from {
    opacity: 0;
    transform: translate(-50%, -50%) scale(0.92);
  }
  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  /* 只保留 110ms 的浮现延迟，去掉缩放与淡入：轻点空格仍然不会闪出圆盘。 */
  .studio-space-lock {
    animation-duration: 1ms;
  }

  .studio-space-lock-disc,
  .studio-space-lock-icon,
  .studio-space-lock[data-phase='settling'] .studio-space-lock-ring-fill {
    transition: none;
  }
}
</style>
