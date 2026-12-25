<script setup lang="ts">
import type { WallpaperEffects } from '@/domain/wallpaper';
import MeowvOSSelect from '@/shared/ui/MeowvOSSelect.vue';
import type { Translate } from '@/i18n';

const props = defineProps<{ effects: WallpaperEffects; t: Translate }>();
const emit = defineEmits<{
  update: [patch: Partial<WallpaperEffects>];
  preview: [patch: Partial<WallpaperEffects>];
}>();
const sliders = [
  { key: 'blur', min: 0, max: 30, unit: 'px' },
  { key: 'brightness', min: 30, max: 150, unit: '%' },
] as const;
const lists = [
  { key: 'fit', values: ['cover', 'contain', 'fill', 'center'] },
  { key: 'transition', values: ['fade', 'zoom', 'none'] },
  { key: 'playback', values: ['always', 'visible', 'performance'] },
] as const;

function range(key: (typeof sliders)[number]['key'], event: Event) {
  return { [key]: (event.target as HTMLInputElement).valueAsNumber };
}
</script>

<template>
  <section class="wallpaper-preference-group">
    <h3 class="wallpaper-group-title">{{ t('wallpaper.effects') }}</h3>
    <div class="wallpaper-settings-group wallpaper-group-panel">
      <label v-for="slider in sliders" :key="slider.key" class="wallpaper-setting-row">
        <span>{{ t('wallpaper.' + slider.key) }}</span>
        <span class="wallpaper-range">
          <input
            type="range"
            :min="slider.min"
            :max="slider.max"
            class="wallpaper-slider"
            :aria-label="t('wallpaper.' + slider.key)"
            :aria-valuetext="props.effects[slider.key] + slider.unit"
            :style="{
              '--range-progress':
                ((props.effects[slider.key] - slider.min) / (slider.max - slider.min)) * 100 + '%',
            }"
            :value="props.effects[slider.key]"
            @input="emit('preview', range(slider.key, $event))"
            @change="emit('update', range(slider.key, $event))"
          />
          <output>{{ props.effects[slider.key] }}{{ slider.unit }}</output>
        </span>
      </label>
      <div v-for="list in lists" :key="list.key" class="wallpaper-setting-row">
        <span>{{ t('wallpaper.' + list.key) }}</span>
        <MeowvOSSelect
          :value="props.effects[list.key]"
          :label="t('wallpaper.' + list.key)"
          :options="
            list.values.map((value) => ({ value, label: t('wallpaper.' + list.key + '.' + value) }))
          "
          @change="(value) => emit('update', { [list.key]: value } as Partial<WallpaperEffects>)"
        />
      </div>
    </div>
  </section>
</template>
