<script setup lang="ts">
import { computed, onMounted, ref, shallowRef, useId, watch } from 'vue';
import type { Translate } from '@/i18n';
import { GUIDE_STEPS, type GuideStep } from './useDesktopStarterGuide';

const props = defineProps<{ t: Translate; step: GuideStep }>();
const emit = defineEmits<{ dismiss: [] }>();
const card = ref<HTMLElement>();
const hintId = useId();
const index = computed(() => GUIDE_STEPS.indexOf(props.step) + 1);
const search = ref(false);
const hint = computed(() => props.t(`desktop.starter.${search.value ? 'search' : props.step}Hint`));
const selectors: Record<GuideStep, string> = {
  apps: '[data-dock-item="app-apps"]',
  calculator: '[data-app-id="app-calculator"]',
  minimize: '[data-window-minimize], [data-window-mobile-minimize]',
  restore: '[data-dock-window="calculator"]',
};
const position = shallowRef<{ left: string; top: string; maxHeight: string; '--tip': string }>();
const ring = shallowRef<{ left: string; top: string; width: string; height: string }>();
const above = ref(false);
let target: HTMLElement | undefined;

function describe(next?: HTMLElement) {
  if (next === target) return;
  if (target) {
    const ids = (target.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter((id) => id && id !== hintId);
    if (ids.length) target.setAttribute('aria-describedby', ids.join(' '));
    else target.removeAttribute('aria-describedby');
  }
  target = next;
  if (target)
    target.setAttribute(
      'aria-describedby',
      [target.getAttribute('aria-describedby'), hintId].filter(Boolean).join(' '),
    );
}

function focusTarget() {
  if (target?.isConnected && !target.closest('[inert]')) target.focus({ preventScroll: true });
}

function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
  const source = event.target;
  if (
    source instanceof Element &&
    !card.value?.contains(source) &&
    !source.matches('body, [data-desktop-root]') &&
    source !== target
  )
    return;
  if (source instanceof HTMLInputElement) return;
  event.preventDefault();
  emit('dismiss');
}

onMounted(() => {
  const panel = card.value!;
  const root = panel.closest<HTMLElement>('[data-desktop-root]')!;
  watch(
    () => props.step,
    (step, _, cleanup) => {
      const dock = step === 'apps' || step === 'restore';
      const host = root.querySelector<HTMLElement>(
        dock
          ? '[data-window-dock]'
          : `[data-window-id="${step === 'calculator' ? 'apps' : 'calculator'}"]`,
      );
      if (!host) return;
      let scrollOnce = true;
      let frame = 0;
      const measure = () => {
        frame = 0;
        const candidates = host.querySelectorAll<HTMLElement>(selectors[step]);
        let anchor = [...candidates].find((element) => element.getClientRects().length);
        if (anchor && scrollOnce && !anchor.closest('[inert]')) {
          scrollOnce = false;
          anchor.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        }
        if (step === 'calculator') {
          const clip = anchor?.closest('[data-app-grid]')?.parentElement?.getBoundingClientRect();
          const box = anchor?.getBoundingClientRect();
          // 被搜索过滤或滚出列表时，指向真实搜索框，不让浮标停在另一个应用上。
          if (
            !anchor ||
            (clip && box && (box.top < clip.top - 1 || box.bottom > clip.bottom + 1))
          ) {
            anchor = host.querySelector<HTMLInputElement>('input[type="search"]') ?? undefined;
          }
        }
        search.value = anchor instanceof HTMLInputElement;
        if (!anchor || anchor.closest('[inert], [data-window-motion-hidden]')) {
          describe();
          ring.value = undefined;
          position.value = undefined;
          return;
        }
        const rect = anchor.getBoundingClientRect();
        // 小屏幕的系统通知可能暂时盖住目标；待通知移开后再恢复当前提示。
        const hit = document
          .elementsFromPoint?.(rect.left + rect.width / 2, rect.top + rect.height / 2)
          .find((element) => !panel.contains(element));
        if (hit?.closest('#meowv-os-global-overlays')) {
          describe();
          ring.value = undefined;
          position.value = undefined;
          return;
        }
        describe(anchor);
        const viewport = window.visualViewport;
        const width = viewport?.width ?? innerWidth;
        const height = viewport?.height ?? innerHeight;
        const edge = 12;
        const gap = dock ? 58 : 20;
        const center = rect.left + rect.width / 2;
        const left = Math.max(
          edge,
          Math.min(center - panel.offsetWidth / 2, width - panel.offsetWidth - edge),
        );
        const upper = rect.top - gap - edge - 28;
        const lower = height - rect.bottom - gap - edge;
        above.value = upper >= lower || (step === 'minimize' && upper >= panel.scrollHeight);
        const available = Math.max(0, above.value ? upper : lower);
        const top = above.value
          ? rect.top - gap - Math.min(available, panel.offsetHeight)
          : rect.bottom + gap;
        position.value = {
          left: `${left}px`,
          top: `${top}px`,
          maxHeight: `${available}px`,
          '--tip': `${Math.max(19, Math.min(panel.offsetWidth - 19, center - left))}px`,
        };
        const padding = step === 'minimize' ? 0 : 3;
        ring.value = {
          left: `${rect.left - padding}px`,
          top: `${rect.top - padding}px`,
          width: `${rect.width + padding * 2}px`,
          height: `${rect.height + padding * 2}px`,
        };
      };
      function schedule() {
        if (!frame) frame = requestAnimationFrame(measure);
      }
      // 只跟踪当步的窗口或程序坞。覆盖懒加载、窗口移动/缩放、程序坞放大和搜索过滤。
      const observer = new MutationObserver(schedule);
      observer.observe(host, {
        subtree: true,
        childList: true,
        attributeFilter: ['inert', 'style', 'data-window-motion-hidden'],
      });
      const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
      const boot = root.closest('[inert]');
      if (boot) observer.observe(boot, { attributeFilter: ['inert'] });
      const overlays = document.getElementById('meowv-os-global-overlays');
      if (overlays)
        observer.observe(overlays, {
          subtree: true,
          childList: true,
          attributeFilter: ['style', 'inert'],
        });
      resize?.observe(panel);
      resize?.observe(host);
      window.addEventListener('resize', schedule);
      window.visualViewport?.addEventListener('resize', schedule);
      window.addEventListener('keydown', escape);
      host.addEventListener('scroll', schedule, true);
      host.addEventListener('transitionend', schedule);
      measure();
      cleanup(() => {
        observer.disconnect();
        resize?.disconnect();
        window.removeEventListener('resize', schedule);
        window.visualViewport?.removeEventListener('resize', schedule);
        window.removeEventListener('keydown', escape);
        host.removeEventListener('scroll', schedule, true);
        host.removeEventListener('transitionend', schedule);
        cancelAnimationFrame(frame);
        describe();
      });
    },
    { immediate: true, flush: 'post' },
  );
});
</script>

<template>
  <div
    v-if="ring"
    class="guide-ring"
    :class="{ round: step === 'minimize' }"
    aria-hidden="true"
    :style="ring"
    data-guide-ring
  />
  <aside
    ref="card"
    class="desktop-starter-guide"
    :class="{ above, anchored: position }"
    :style="position"
    :data-desktop-starter-guide="step"
    aria-labelledby="desktop-starter-guide-title"
    data-ignore-space-lock
    data-no-stage
    @click.stop
    @contextmenu.prevent.stop
    @wheel.stop
    @keydown.stop.esc.prevent="$emit('dismiss')"
    @keydown.left.stop
    @keydown.right.stop
  >
    <div class="guide-body meowv-os-glass-surface">
      <header>
        <span class="guide-progress" aria-hidden="true">
          <i v-for="n in GUIDE_STEPS.length" :key="n" :class="{ reached: n <= index }" />
        </span>
        <span aria-hidden="true">{{ index }} / {{ GUIDE_STEPS.length }}</span>
        <button type="button" @click="$emit('dismiss')">{{ t('desktop.starter.dismiss') }}</button>
      </header>
      <div aria-live="polite" aria-atomic="true" :id="hintId">
        <span class="sr-only">{{
          t('desktop.starter.progress', { step: index, total: GUIDE_STEPS.length })
        }}</span>
        <h2 id="desktop-starter-guide-title">{{ t(`desktop.starter.${step}`) }}</h2>
        <p>{{ hint }}</p>
      </div>
      <button class="sr-only focus:not-sr-only" type="button" @click="focusTarget">
        {{ t('desktop.starter.focus') }}
      </button>
    </div>
  </aside>
</template>

<style scoped>
.guide-ring,
.desktop-starter-guide {
  position: fixed;
  z-index: 255;
}
.guide-ring {
  pointer-events: none;
  border-radius: var(--radius-menu);
  outline: 2px solid var(--accent);
  box-shadow:
    0 0 0 4px var(--surface),
    0 0 0 9px var(--meowv-os-selected);
}
.guide-ring.round {
  border-radius: 50%;
  box-shadow: 0 0 0 3px var(--surface);
}
.desktop-starter-guide {
  width: min(19rem, calc(100% - 24px));
  visibility: hidden;
}
.desktop-starter-guide.anchored {
  visibility: visible;
}
.desktop-starter-guide::after {
  content: '';
  position: absolute;
  top: -7px;
  left: var(--tip);
  width: 14px;
  height: 8px;
  transform: translateX(-50%);
  background: var(--meowv-os-raised);
  clip-path: polygon(50% 0, 100% 100%, 0 100%);
}
.desktop-starter-guide.above::after {
  top: auto;
  bottom: -7px;
  transform: translateX(-50%) rotate(180deg);
}
.guide-body {
  max-height: inherit;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 8px 16px 16px;
  border-radius: var(--radius-widget);
  color: var(--text);
}
header,
.guide-progress {
  display: flex;
  align-items: center;
}
header {
  gap: 10px;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  font-variant-numeric: tabular-nums;
}
.guide-progress {
  gap: 4px;
}
.guide-progress i {
  width: 18px;
  height: 4px;
  border-radius: var(--radius-pill);
  background: var(--meowv-os-control);
}
.guide-progress .reached {
  background: var(--meowv-os-accent);
}
header button {
  margin-inline: auto -8px;
  padding-inline: 8px;
  min-height: var(--control-size-compact);
  border-radius: var(--radius-control-compact);
}
header button:is(:hover, :focus-visible) {
  color: var(--text);
  background: var(--meowv-os-hover);
}
h2 {
  font-size: var(--text-headline-size);
  font-weight: var(--font-weight-semibold);
}
p {
  margin-top: 4px;
  font-size: var(--text-control-size);
  line-height: 1.55;
  color: var(--text-secondary);
}
@media (pointer: coarse) {
  header button {
    min-height: var(--control-size-touch);
  }
}
@media (prefers-reduced-motion: no-preference) {
  .guide-ring:not(.round) {
    animation: highlight 550ms ease-out 2 alternate;
  }
  @keyframes highlight {
    from {
      box-shadow:
        0 0 0 4px var(--surface),
        0 0 0 5px var(--meowv-os-selected);
    }
    to {
      box-shadow:
        0 0 0 4px var(--surface),
        0 0 0 14px var(--meowv-os-selected);
    }
  }
}
</style>
