<script setup lang="ts">
import { defaultT as t } from '@/i18n';
import { AppIcon, UiIcon } from '@/shared/icons';

defineEmits<{ login: [] }>();
</script>

<template>
  <div class="welcome">
    <div class="intro">
      <div aria-hidden="true" class="art">
        <span class="speech left"></span>
        <AppIcon name="chat" size="80px" />
        <span class="speech right"></span>
      </div>
      <h2>{{ t('chat.welcome') }}</h2>
      <p>{{ t('chat.invite') }}</p>
      <button type="button" class="meowv-os-primary-button" @click="$emit('login')">
        {{ t('chat.join') }} <UiIcon name="arrow-right" :size="18" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.welcome {
  flex: 1;
  display: flex;
  overflow: auto;
  padding: 16px;
  text-align: center;
  container-type: size;
}
.intro {
  width: min(100%, 340px);
  margin: auto;
  color: var(--text-muted);
  font-size: var(--text-body-size);
  line-height: 1.6;
  text-wrap: balance;
}
.art {
  position: relative;
  display: grid;
  place-items: center;
  width: min(100%, 200px);
  margin: 0 auto 18px;
  isolation: isolate;
}
.art::before {
  content: '';
  position: absolute;
  inset: -36px -12px;
  z-index: -1;
  background: radial-gradient(ellipse, rgb(28 213 179 / 21%), transparent 69%);
}
.speech {
  position: absolute;
  display: grid;
  place-items: center;
  width: 42px;
  height: 28px;
  border: 1px solid var(--glass-control-rim);
  border-radius: 16px 16px 16px 5px;
  background: light-dark(rgb(255 255 255 / 72%), rgb(255 255 255 / 12%));
  color: var(--meowv-os-accent);
}
.speech::after {
  content: '';
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  box-shadow:
    -7px 0,
    7px 0;
}
.left {
  left: 0;
  bottom: 8px;
  rotate: -9deg;
}
.right {
  right: 4px;
  top: 4px;
  rotate: 9deg;
  scale: 0.85;
  border-radius: 16px 16px 5px;
  background: color-mix(in srgb, var(--meowv-os-accent) 16%, transparent);
}
h2 {
  color: var(--text);
  font-size: var(--text-title-size);
  font-weight: var(--font-weight-semibold);
  margin-bottom: 4px;
}
button {
  margin-top: 24px;
  padding-inline: 26px;
  border-radius: 999px;
  font-size: var(--text-body-size);
}
@container (max-height: 310px) {
  .art {
    margin-bottom: 6px;
  }
  button {
    margin-top: 12px;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .art,
  h2,
  p,
  button {
    animation: arrive 260ms ease-out backwards;
  }
  h2,
  p {
    animation-delay: 60ms;
  }
  button {
    animation-delay: 120ms;
  }
  .speech {
    animation: float 3s ease-in-out infinite alternate;
  }
  .right {
    animation-delay: -3s;
  }
  button svg {
    transition: translate 160ms ease-out;
  }
  button:is(:hover, :focus-visible) svg {
    translate: 3px;
  }
}
@keyframes arrive {
  from {
    opacity: 0;
    translate: 0 5px;
  }
}
@keyframes float {
  to {
    translate: 0 -4px;
  }
}
</style>
