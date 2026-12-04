<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import type { WallpaperMediaType, WallpaperSource } from '@/domain/wallpaper';
import {
  useWallpaperStore,
  wallpaperError,
  WallpaperEffects,
  WallpaperSurface,
  WALLPAPER_FILE_ACCEPT,
} from '@/features/wallpaper';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import StudioSelect from '@/shared/ui/StudioSelect.vue';
import SettingSwitch from '@/shared/ui/SettingSwitch.vue';

const { t } = defineProps<{ t: Translate }>();
const emit = defineEmits<{ openWallpaper: [] }>();
const wallpaper = useWallpaperStore();
const target = ref<'manual' | 'lockScreen'>('manual');
const config = computed(() => wallpaper.state.config);
const editable = computed(() =>
  target.value === 'manual' ? config.value.desktop.manual : config.value.lockScreen.independent,
);
const controls = computed(() => ({
  ...editable.value.effects,
  ...wallpaper.previews[target.value],
}));
const presentation = computed(() =>
  target.value === 'lockScreen' && config.value.lockScreen.followDesktop
    ? wallpaper.active
    : { source: editable.value.source, effects: controls.value },
);
const colors = [
  '#182B49',
  '#101827',
  '#384A42',
  '#564267',
  '#8D505E',
  '#BB966C',
  '#BABEC7',
  '#F3F0E8',
];
const color = ref(colors[0]!);
const url = ref('');
const mediaType = ref<WallpaperMediaType>('image');
const file = ref<HTMLInputElement>();
onBeforeUnmount(() => {
  wallpaper.previewEffects('manual');
  wallpaper.previewEffects('lockScreen');
});

async function run(operation: Promise<boolean>, notify = true) {
  try {
    if ((await operation) && notify)
      showToast(t('wallpaper.applied'), { kind: 'success', key: 'wallpaper' });
  } catch (error) {
    showToast(wallpaperError(error), { kind: 'error', key: 'wallpaper' });
  }
}

function apply(source: WallpaperSource) {
  void run(wallpaper.setWallpaper(target.value, source));
}

function onFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const selected = input.files?.[0];
  input.value = '';
  if (selected) void run(wallpaper.importFile(target.value, selected));
}
</script>

<template>
  <section class="space-y-4" data-wallpaper-settings>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="wallpaper-tabs">
        <button type="button" :aria-pressed="target === 'manual'" @click="target = 'manual'">
          {{ t('wallpaper.desktopTarget') }}
        </button>
        <button
          type="button"
          :aria-pressed="target === 'lockScreen'"
          @click="target = 'lockScreen'"
        >
          {{ t('wallpaper.lockTarget') }}
        </button>
      </div>
      <button type="button" class="desktop-app-button" @click="emit('openWallpaper')">
        {{ t('wallpaper.openApp') }}
      </button>
    </div>

    <div class="relative aspect-video overflow-hidden rounded-xl">
      <WallpaperSurface
        still
        :profile="presentation"
        :scope="wallpaper.storage"
        :scope-version="wallpaper.scopeVersion"
      />
    </div>
    <p v-if="target === 'manual'" class="desktop-caption" role="status">
      {{ t(config.desktop.manager === 'app' ? 'wallpaper.managed' : 'wallpaper.manual') }}
    </p>
    <SettingSwitch
      v-else
      :label="t('wallpaper.followDesktop')"
      :checked="config.lockScreen.followDesktop"
      @change="(enabled) => run(wallpaper.setLockScreenFollowDesktop(enabled), false)"
    />

    <template v-if="target === 'manual' || !config.lockScreen.followDesktop">
      <fieldset class="wallpaper-settings-group">
        <legend>{{ t('wallpaper.color') }}</legend>
        <div class="wallpaper-setting-row">
          <div class="settings-theme-colors">
            <button
              v-for="swatch in colors"
              :key="swatch"
              class="settings-theme-color"
              type="button"
              :style="{ '--swatch': swatch }"
              :aria-label="swatch"
              :title="swatch"
              :aria-pressed="
                editable.source.kind === 'color' &&
                editable.source.color.toLowerCase() === swatch.toLowerCase()
              "
              @click="apply({ kind: 'color', color: swatch })"
            />
          </div>
        </div>
        <div class="wallpaper-setting-row">
          <label class="flex items-center gap-2">
            {{ t('wallpaper.customColor') }}
            <input v-model="color" type="color" class="size-8" />
          </label>
          <button type="button" class="desktop-app-button" @click="apply({ kind: 'color', color })">
            {{ t('common.apply') }}
          </button>
        </div>
      </fieldset>

      <form
        class="wallpaper-settings-group p-3"
        @submit.prevent="apply({ kind: 'remote', mediaType, url: url.trim() })"
      >
        <label class="settings-group-title" for="wallpaper-url">{{ t('wallpaper.url') }}</label>
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <input
            id="wallpaper-url"
            v-model="url"
            class="studio-input min-w-36 flex-1"
            type="url"
            maxlength="4096"
            required
            :placeholder="t('wallpaper.urlHint')"
          />
          <StudioSelect
            :value="mediaType"
            :label="t('wallpaper.content')"
            :options="
              (['image', 'video'] as const).map((value) => ({
                value,
                label: t('wallpaper.' + value),
              }))
            "
            @change="(value) => (mediaType = value)"
          />
          <button type="submit" class="desktop-app-button">{{ t('common.apply') }}</button>
        </div>
      </form>

      <div class="wallpaper-settings-group p-3">
        <input ref="file" hidden type="file" :accept="WALLPAPER_FILE_ACCEPT" @change="onFile" />
        <button type="button" class="desktop-app-button" @click="file?.click()">
          {{ t('wallpaper.local') }}
        </button>
        <p class="desktop-caption mt-1">{{ t('wallpaper.fileLimit') }}</p>
      </div>

      <WallpaperEffects
        :effects="controls"
        :t="t"
        @preview="(patch) => wallpaper.previewEffects(target, patch)"
        @update="(patch) => run(wallpaper.setEffects(target, patch), false)"
      />
    </template>
    <p v-if="wallpaper.unavailable" class="desktop-caption" role="status">
      {{ t('wallpaper.unavailable') }}
    </p>
    <p v-if="wallpaper.loading" class="desktop-caption" role="status">
      {{ t('wallpaper.loading') }}
    </p>
  </section>
</template>
