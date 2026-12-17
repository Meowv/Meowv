<script setup lang="ts">
import { computed, watch } from 'vue';
import type { ControlSize } from '@/domain/controlCenter';
import DisplayBrightness from './DisplayBrightness.vue';
import SoundVolume from './SoundVolume.vue';
import AppearanceOptions from './AppearanceOptions.vue';
import ControlGlyph from './ControlGlyph.vue';
import { MediaControlCard, useMediaStore } from '@/features/media';
import { useMusicStore } from '@/features/music';
import { useRadioStore } from '@/features/radio';
import type { ControlDefinition } from './registry';
import type { ControlRuntime } from './runtime';

const props = defineProps<{
  definition: ControlDefinition;
  size: ControlSize;
  runtime: ControlRuntime;
  preview?: boolean;
  expanded?: boolean;
}>();
const emit = defineEmits<{ detail: [trigger: HTMLElement] }>();
const unavailable = computed(() => !props.runtime.available(props.definition));
const state = computed(() => {
  const current = props.runtime.state(props.definition);
  return unavailable.value
    ? { ...current, subtitle: props.runtime.t('controlCenter.unavailable') }
    : current;
});
const title = computed(() => props.runtime.t(props.definition.title));
const pending = computed(() => props.runtime.busy(props.definition));
const media = useMediaStore();
const mediaSource = computed(() => {
  const source = props.definition.mediaSource;
  return source === 'active' ? (media.item?.source ?? 'music') : source;
});
watch(
  [mediaSource, () => props.preview],
  ([source, preview]) => {
    if (preview) return;
    if (source === 'music') useMusicStore();
    if (source === 'radio') useRadioStore();
  },
  { immediate: true },
);

function openMediaApp() {
  const source = mediaSource.value;
  if (source) void props.runtime.context.openApp(source);
}

const hasDetail = computed(() => props.definition.kind === 'status');

function activate(event: MouseEvent) {
  if (hasDetail.value) emit('detail', event.currentTarget as HTMLElement);
  else void props.runtime.execute(props.definition);
}
</script>

<template>
  <div
    class="control-tile"
    :class="[
      'control-size-' + size,
      {
        'control-is-active': definition.kind === 'toggle' && state.active && !unavailable,
        'control-is-unavailable': unavailable && !preview,
      },
    ]"
    :data-preview="preview ? '' : undefined"
    :aria-hidden="preview ? true : undefined"
    :inert="preview || undefined"
  >
    <div v-if="definition.kind === 'selector' && size === '4x1'" class="control-appearance">
      <AppearanceOptions :definition="definition" :runtime="runtime" :preview="preview" />
    </div>
    <DisplayBrightness
      v-else-if="definition.kind === 'brightness'"
      :t="runtime.t"
      :preview="preview"
    />
    <SoundVolume v-else-if="definition.kind === 'volume'" :t="runtime.t" :preview="preview" />
    <MediaControlCard
      v-else-if="definition.kind === 'media' && mediaSource"
      :source="mediaSource"
      :size="size"
      :t="runtime.t"
      :preview="preview"
      :open-app="openMediaApp"
    />
    <component
      :is="preview ? 'div' : 'button'"
      v-else
      class="control-tile-button"
      :type="preview ? undefined : 'button'"
      :disabled="!preview && (unavailable || pending)"
      :title="preview ? undefined : state.subtitle ? title + ' · ' + state.subtitle : title"
      :aria-label="title"
      :aria-description="state.subtitle"
      :aria-haspopup="hasDetail ? 'dialog' : undefined"
      :aria-expanded="hasDetail ? !!expanded : undefined"
      :aria-pressed="definition.kind === 'toggle' ? !!state.active : undefined"
      :aria-busy="pending || undefined"
      @click="activate"
    >
      <span class="control-icon-base">
        <ControlGlyph :definition="definition" :runtime="runtime" />
      </span>
      <span v-if="size !== '1x1'" class="control-tile-text">
        <strong>{{ title }}</strong>
        <small v-if="state.subtitle">{{ state.subtitle }}</small>
      </span>
    </component>
  </div>
</template>
