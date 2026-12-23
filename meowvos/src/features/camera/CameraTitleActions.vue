<script setup lang="ts">
import { defaultT } from '@/i18n';
import { UiIcon } from '@/shared/icons';
import { cameraChrome } from './chrome';
</script>

<template>
  <div
    v-if="cameraChrome.visible"
    class="camera-title-actions"
    data-camera-title-actions
    data-no-drag
  >
    <span
      class="camera-title-status"
      role="status"
      aria-live="polite"
      :data-phase="cameraChrome.phase"
    >
      {{ cameraChrome.status }}
    </span>
    <button
      type="button"
      class="camera-title-action meowv-os-control-glow"
      data-camera-refresh
      :aria-label="defaultT('camera.refreshDevices')"
      :title="defaultT('camera.refreshDevices')"
      :aria-busy="cameraChrome.refreshing || undefined"
      :disabled="!cameraChrome.canRefresh || cameraChrome.refreshing"
      @pointerdown.stop
      @click.stop="cameraChrome.refresh()"
    >
      <UiIcon
        :name="cameraChrome.refreshing ? 'loader' : 'refresh'"
        :size="16"
        :class="{ loading: cameraChrome.refreshing }"
        aria-hidden="true"
      />
    </button>
  </div>
</template>

<style scoped>
.camera-title-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}
.camera-title-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  overflow: hidden;
  color: var(--text-muted);
  font-size: var(--text-caption-size);
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.camera-title-status::before {
  content: '';
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
.camera-title-status[data-phase='playing'] {
  color: var(--meowv-os-success);
}
.camera-title-status[data-phase='error'] {
  color: var(--meowv-os-danger);
}
.camera-title-action {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: var(--control-size-compact);
  height: var(--control-size-compact);
  padding: 0;
  border: 0;
  border-radius: var(--radius-control-compact);
  background: transparent;
  color: var(--text-secondary);
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);
}
.camera-title-action:hover:not(:disabled) {
  background: var(--meowv-os-hover);
  color: var(--text);
}
.camera-title-action:active:not(:disabled) {
  background: var(--meowv-os-selected);
}
.camera-title-action:disabled {
  cursor: default;
  opacity: 0.42;
}
.camera-title-action:focus-visible:not(:disabled) {
  background: var(--meowv-os-focus);
  color: var(--text);
  outline: none;
}
@media (prefers-reduced-motion: no-preference) {
  .loading {
    animation: camera-title-loading 1s linear infinite;
  }
}
@keyframes camera-title-loading {
  to {
    transform: rotate(1turn);
  }
}
@media (pointer: coarse) {
  .camera-title-action {
    width: var(--control-size-touch);
    height: var(--control-size-touch);
  }
}
</style>
