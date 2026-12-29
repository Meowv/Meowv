<script setup lang="ts">
import { computed, inject, ref, watch } from 'vue';
import type { Translate } from '@/i18n';
import AppIcon from '@/shared/icons/AppIcon.vue';
import { guideKey, steps } from './useGuide';
const props = defineProps<{ t: Translate; welcome: boolean }>();
const emit = defineEmits<{ dismiss: []; start: []; browse: [] }>();
const tour = inject(guideKey)!;
const { step, page, state, front } = tour;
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
      <div class="hello" aria-hidden="true"><span>你好</span><span lang="en">Hello</span></div>
      <h1 id="desktop-starter-guide-title">{{ t('guide.welcome') }}</h1>
      <p>{{ t('guide.subtitle') }}</p>
      <div aria-hidden="true" class="samples">
        <AppIcon
          v-for="(icon, i) in ['wallpapers', 'widgets', 'music', 'explore', 'notes'] as const"
          :name="icon"
          :key="icon"
          :size="44"
          :style="{ animationDelay: i * 0.08 + 's' }"
        />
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
  border-radius: 23px;
  background: var(--meowv-os-raised);
  color: var(--text);
  box-shadow:
    0 14px 50px #0003,
    inset 0 0 0 1px #8883;
  backdrop-filter: blur(32px);
  font-size: 13px;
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
  margin: 10px auto 27px;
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
  background: var(--accent);
  color: white;
  margin-left: auto;
}
.samples {
  display: flex;
  justify-content: center;
  gap: 10px;
  margin: 0 auto 26px;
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
  border: 1px solid #ffffff42;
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
  .samples > * {
    animation: rise 0.5s backwards;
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
    42%,
    80% {
      opacity: 0;
      transform: translateY(-5px);
    }
  }
  @keyframes en {
    0%,
    32%,
    96% {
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
