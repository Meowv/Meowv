<script setup lang="ts">
import type { Translate } from '@/i18n';
import { computed, inject, ref, watch } from 'vue';
import { launcherApps } from '@/app/registry';
import AppIcon from '@/shared/icons/AppIcon.vue';
import { guideKey, steps } from './useGuide';
const props = defineProps<{ t: Translate; welcome: boolean; width: number }>();
const emit = defineEmits<{ dismiss: []; start: []; browse: [] }>();
const tour = inject(guideKey)!;
const { step, page, state, front } = tour;
const featured = [
  'wallpaper',
  'widgets',
  'weather',
  'calendar',
  'music',
  'radio',
  'notes',
  'tools',
  'preview',
  'chat',
];
const shortcuts = computed(() => {
  const apps = launcherApps();
  const limit = props.width < 540 ? 6 : props.width < 900 ? 8 : 10;
  return featured.flatMap((id) => apps.filter((app) => app.windowId === id)).slice(0, limit);
});
function launch(id: string) {
  if (tour.open(id)) emit('dismiss');
}
const compact = ref(false);
const card = ref<HTMLElement>();
watch(
  () => props.welcome,
  (welcome, _, cleanup) => {
    if (!welcome) return;
    function keyboard(event: KeyboardEvent) {
      if (
        event.isComposing ||
        event.defaultPrevented ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
      )
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        emit('dismiss');
      }
      if (event.key !== 'Tab') return;
      const buttons = Array.from(card.value?.querySelectorAll('button') ?? []);
      if (!buttons.length) return;
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      event.preventDefault();
      buttons[
        index < 0
          ? event.shiftKey
            ? buttons.length - 1
            : 0
          : (index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length
      ]?.focus();
    }
    window.addEventListener('keydown', keyboard, true);
    cleanup(() => window.removeEventListener('keydown', keyboard, true));
  },
  { immediate: true },
);
const completed = computed(() => !!step.value && state.value.earned.includes(step.value));
const targets = {
  intro: '[data-dock-tray]',
  wallpaper: '[data-wallpaper-id] .wallpaper-card-main:not([aria-current=true])',
  widgets: '[data-window-id="widgets"] .gallery-add',
  music: '[data-window-id="music"] input',
  explore: '[data-explore-site] .explore-site-actions button:last-child:not(:disabled)',
  notes: '[data-notes-create]',
  apps: '[data-window-id="apps"] input[type=search]',
};
watch(
  [step, front],
  ([id, active], _, cleanup) => {
    if (!id) return;
    compact.value = false;
    if (
      id !== 'intro' &&
      !active?.startsWith(id) &&
      !(id === 'notes' && active?.startsWith('note-'))
    )
      return;
    let current: Element | undefined;
    function update() {
      const el = Array.from(document.querySelectorAll(targets[id])).find((node) => {
        if (node.closest('[inert]')) return false;
        const rect = node.getBoundingClientRect();
        return (
          rect.width > 0 &&
          rect.top >= 0 &&
          rect.bottom <= window.innerHeight &&
          rect.left >= 0 &&
          rect.right <= window.innerWidth
        );
      });
      if (el === current) return;
      current?.removeAttribute('data-guide-highlight');
      current = el;
      current?.setAttribute('data-guide-highlight', '');
    }
    update();
    let frame = 0;
    function schedule() {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          update();
        });
    }
    const observer = new MutationObserver(schedule);
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    const host = document.querySelector('[data-window-host]');
    if (host)
      observer.observe(host, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['inert'],
      });
    cleanup(() => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      current?.removeAttribute('data-guide-highlight');
    });
  },
  { immediate: true, flush: 'post' },
);
</script>
<template>
  <aside
    ref="card"
    data-desktop-starter-guide
    :class="{ welcome, compact }"
    aria-labelledby="desktop-starter-guide-title"
    @keydown.esc.stop.prevent="welcome ? $emit('dismiss') : tour.pause()"
  >
    <div v-if="welcome" class="hero">
      <div class="hello" aria-hidden="true">
        <span>{{ t('desktop.welcome') }}</span><span lang="en">{{ t('guide.hello') }}</span>
      </div>
      <h1 id="desktop-starter-guide-title">{{ t('guide.welcome') }}</h1>
      <p>{{ t('guide.subtitle') }}</p>
      <div class="samples" role="group" :aria-label="t('desktop.apps')">
        <button
          type="button"
          v-for="(app, i) in shortcuts"
          :key="app.id"
          :aria-label="t(app.titleKey)"
          :data-welcome-app="app.windowId"
          :style="{ animationDelay: Math.abs(i - (shortcuts.length - 1) / 2) * 70 + 'ms' }"
          @click="launch(app.windowId)"
        >
          <AppIcon :name="app.icon" size="var(--icon-size)" />
          <span aria-hidden="true">{{ t(app.titleKey) }}</span>
        </button>
      </div>
      <nav>
        <button class="primary" @click="$emit('start')">{{ t('guide.start') }}</button><button
          @click="$emit('browse')"
        >
          {{ t('guide.browse') }}
        </button>
      </nav>
      <button class="skip" @click="$emit('dismiss')">{{ t('guide.skip') }}</button>
    </div>
    <template v-else-if="step">
      <div class="track"><i :style="{ width: ((page + 1) * 100) / steps.length + '%' }" /></div>
      <header>
        <span>{{ page + 1 }} / {{ steps.length }}</span>
        <button @click="compact = !compact">
          {{ t(compact ? 'guide.expand' : 'guide.collapse') }}
        </button>
        <button @click="tour.pause">{{ t('guide.pause') }}</button>
      </header>
      <div aria-live="polite">
        <h2 id="desktop-starter-guide-title">
          {{ t('guide.' + step) }} <small v-if="completed">✓ {{ t('guide.success') }}</small>
        </h2>
        <p v-if="!compact">{{ t('guide.' + step + 'Hint') }}</p>
      </div>
      <nav v-if="!compact">
        <button v-if="page" @click="tour.go(page - 1)">{{ t('guide.previous') }}</button>
        <button v-if="step !== 'intro'" @click="tour.next">
          {{ t(completed ? 'guide.next' : 'guide.pass') }}
        </button>
        <button v-if="step === 'intro'" class="primary" @click="tour.next">
          {{ t('guide.next') }}
        </button>
        <button v-else-if="step === 'apps' && completed" class="primary" @click="tour.train">
          {{ t('guide.practice') }}
        </button>
        <button v-else-if="front !== step" class="primary" @click="tour.launch">
          {{ t('guide.open') }}
        </button>
      </nav>
    </template>
    <template v-else>
      <AppIcon name="guide" />
      <h2 id="desktop-starter-guide-title">{{ t('guide.done') }}</h2>
      <p>
        {{
          steps
            .filter((id) => state.earned.includes(id))
            .map((id) => t('guide.award.' + id))
            .join(' · ')
        }}
      </p>
      <p>{{ t('guide.return') }}</p>
      <nav>
        <button @click="tour.pause">{{ t('guide.finish') }}</button><button
          class="primary"
          @click="tour.browse"
        >
          {{ t('guide.title') }}
        </button>
      </nav>
    </template>
  </aside>
</template>
<style scoped>
.track {
  height: 3px;
  background: #8883;
  border-radius: 3px;
  overflow: hidden;
  margin-bottom: 5px;
}
.track i {
  display: block;
  height: 100%;
  background: var(--accent);
}
aside {
  position: fixed;
  z-index: 255;
  right: 16px;
  bottom: clamp(84px, 13vh, 130px);
  width: min(355px, calc(100vw - 32px));
  max-height: calc(100dvh - 136px);
  overflow: auto;
  padding: 17px;
  border-radius: var(--radius-window);
  background: var(--meowv-os-raised);
  color: var(--text);
  box-shadow: var(--panel-shadow);
  backdrop-filter: blur(32px);
  font-size: var(--text-control-size);
}
.welcome {
  inset: 0;
  width: auto;
  max-height: none;
  border-radius: 0;
  display: grid;
  place-items: safe center;
  background:
    radial-gradient(ellipse at 20% 20%, #3d7ce24a, transparent 62%),
    linear-gradient(#0b12264d, #10183bb3);
  color: white;
  backdrop-filter: blur(18px) saturate(1.32);
  text-align: center;
}
.hero {
  margin: auto;
  padding: 24px 0;
  text-shadow: 0 1px 15px #0003;
}
.hello {
  display: grid;
  font-size: clamp(68px, 12vw, 148px);
  letter-spacing: -0.065em;
  font-weight: 650;
  line-height: 1.35;
}
.hello span {
  grid-area: 1/1;
}
.hello span + span {
  opacity: 0;
}
h1 {
  font-size: clamp(23px, 3vw, 34px);
  letter-spacing: -0.025em;
  font-weight: 600;
}
h2 {
  font-size: 17px;
  font-weight: 650;
  margin-top: 8px;
}
small {
  font-size: 11px;
  color: var(--accent);
}
p {
  margin: 7px 0 16px;
  line-height: 1.7;
  opacity: 0.85;
}
.welcome p {
  font-size: 15px;
  max-width: 32em;
  margin: 10px auto 44px;
  text-wrap: balance;
}
nav,
header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
header span {
  margin-right: auto;
  font-variant-numeric: tabular-nums;
}
header button,
.skip {
  opacity: 0.8;
}
button {
  border-radius: 99px;
  padding: 6px 9px;
  cursor: pointer;
}
nav button {
  background: #8882;
  min-height: 36px;
}
.primary {
  background: var(--meowv-os-accent);
  color: var(--meowv-os-accent-ink);
  margin-left: auto;
}
.samples {
  --icon-size: 48px;
  display: flex;
  justify-content: center;
  gap: 6px;
  margin: 0 auto 26px;
}
.samples button {
  display: grid;
  place-items: center;
  position: relative;
  padding: 4px;
  border-radius: 14px;
}
.samples button:hover {
  box-shadow: none;
}
.samples button:focus-visible {
  background: var(--meowv-os-focus);
}
.samples button span {
  position: absolute;
  bottom: calc(100% + 5px);
  width: max-content;
  border-radius: 8px;
  background: #111827e6;
  color: white;
  font-size: var(--text-control-size);
  padding: 4px 10px;
  opacity: 0;
  pointer-events: none;
}
.samples button:focus-visible span {
  opacity: 1;
}
@media (hover: hover) {
  .samples button:hover span {
    opacity: 1;
  }
}
@media (max-width: 1199px) {
  .samples {
    --icon-size: 44px;
  }
}
@media (max-width: 899px) {
  .samples {
    --icon-size: 40px;
  }
}
@media (max-width: 539px) {
  .samples {
    --icon-size: 36px;
    gap: clamp(0px, calc(25vw - 75px), 6px);
  }
}
@media (max-width: 309px) {
  .samples {
    --icon-size: calc((100vw - 90px) / 6);
  }
}
.welcome nav {
  justify-content: center;
  gap: 12px;
}
.welcome nav button {
  margin: 0;
  padding: 12px 25px;
  font-size: 15px;
  background: #ffffff26;
  border: 1px solid transparent;
}
.welcome .primary {
  background: #fff;
  color: #162441;
}
.skip {
  margin-top: 16px;
}
button:hover {
  box-shadow: inset 0 0 0 2px #aaa7;
  opacity: 1;
}
:global([data-guide-highlight]) {
  outline: 3px solid var(--accent) !important;
  outline-offset: 3px;
  box-shadow: 0 0 0 7px #78aaff50 !important;
}
@media (prefers-reduced-motion: no-preference) {
  .samples button {
    animation: pop 0.44s cubic-bezier(0.22, 1.35, 0.45, 1) backwards;
    transition: transform var(--duration-normal) ease-out;
  }
  @keyframes pop {
    from {
      opacity: 0;
      transform: translateY(12px) scale(0.65);
    }
  }
  @media (hover: hover) and (min-width: 540px) {
    .samples button:has(+ button:hover) {
      transform: translateX(-6px) scale(1.06);
    }
    .samples button:hover + button {
      transform: translateX(6px) scale(1.06);
    }
    .samples button:hover {
      transform: translateY(-5px) scale(1.2);
      z-index: 1;
    }
  }
  .hero,
  aside:not(.welcome) {
    animation: rise 0.45s ease-out;
  }
  .hello span:first-child {
    animation: zh 4.6s ease-in-out;
  }
  .hello span + span {
    animation: en 4.6s ease-in-out;
  }
  @keyframes rise {
    from {
      opacity: 0;
      transform: translateY(12px);
    }
  }
  @keyframes zh {
    0%,
    27%,
    100% {
      opacity: 1;
    }
    36%,
    87% {
      opacity: 0;
      transform: translateY(-5px);
    }
  }
  @keyframes en {
    0%,
    36%,
    87% {
      opacity: 0;
    }
    48%,
    77% {
      opacity: 1;
    }
  }
}
@media (max-width: 540px) {
  aside {
    bottom: 74px;
    max-height: 45dvh;
  }
  aside:not(.welcome) {
    padding: 11px 13px;
    font-size: 12px;
  }
  .compact {
    width: auto;
  }
  .welcome {
    max-height: none;
  }
}
</style>
