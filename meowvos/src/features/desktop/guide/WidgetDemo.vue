<script setup lang="ts">
import { activeLocale, type Translate } from '@/i18n';
import { computed, inject, ref, watch, onBeforeUnmount } from 'vue';
import { WIDGET_SIZE_MAP, type DesktopItem, type WidgetSize } from '@/domain/desktop';
import {
  WIDGET_TYPES,
  WidgetRenderer,
  getWidgetDefinition,
  createDefaultConfig,
  normalizeWidgetSize,
  normalizeWidgetConfig,
  widgetSizeLabel,
} from '@/features/widgets';
import DesktopWidgetTile from '../items/DesktopWidgetTile.vue';
import MeowvOSSelect from '@/shared/ui/MeowvOSSelect.vue';
import { UiIcon } from '@/shared/icons';
import { addGuideWidget } from './useGuide';
const { t } = defineProps<{ t: Translate }>();
const add = inject(addGuideWidget)!;
const type = ref<(typeof WIDGET_TYPES)[number]>('clock');
const options = computed(() =>
  WIDGET_TYPES.map((value) => ({ value, label: t(getWidgetDefinition(value)!.meta.labelKey) })),
);
const size = ref<WidgetSize>(normalizeWidgetSize(type.value));
const sizes = computed(() =>
  getWidgetDefinition(type.value)!.layout.sizes.map((value) => ({
    value,
    label: widgetSizeLabel(value).replace('x', ' × '),
  })),
);
watch(
  type,
  (id) => {
    size.value = normalizeWidgetSize(id);
  },
  { flush: 'sync' },
);
const item = computed<DesktopItem>(() => {
  const config = createDefaultConfig(type.value);
  return {
    id: 'guide-demo-' + type.value,
    type: 'widget',
    title: '',
    widgetType: type.value,
    widgetSize: size.value,
    widgetConfig: config && normalizeWidgetConfig(config, size.value),
  };
});
const span = computed(() => WIDGET_SIZE_MAP[size.value]);
const busy = ref(false);
const done = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
watch(item, () => {
  clearTimeout(timer);
  done.value = false;
});
onBeforeUnmount(() => clearTimeout(timer));
async function submit() {
  if (busy.value || done.value) return;
  busy.value = true;
  const current = item.value;
  try {
    const success = await add({ type: type.value, size: size.value, config: current.widgetConfig });
    if (success && current === item.value) {
      done.value = true;
      timer = setTimeout(() => {
        done.value = false;
      }, 1500);
    }
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <div class="demo">
    <div class="choices">
      <strong>{{ t('guide.demo') }}</strong>
      <MeowvOSSelect
        :value="type"
        :options="options"
        :label="t('desktop.widgets')"
        @change="type = $event"
      />
      <MeowvOSSelect
        :value="size"
        :options="sizes"
        :label="t('guide.size')"
        @change="size = $event"
      />
      <button class="desktop-app-button" :disabled="busy || done" @click="submit">
        <UiIcon :name="done ? 'confirm' : 'add'" :size="16" />{{
          t(
            done
              ? 'guide.added'
              : type === 'stickyNote'
                ? 'guide.noteAdd'
                : 'desktop.addAppShortcut',
          )
        }}
      </button>
    </div>
    <DesktopWidgetTile
      :key="item.id + size"
      :item="item"
      preview
      inert
      :style="{ width: span.cols * 76 + 'px', height: span.rows * 76 + 'px', maxWidth: '100%' }"
    >
      <WidgetRenderer :item="item" :language="activeLocale" :t="t" preview />
    </DesktopWidgetTile>
  </div>
</template>
<style scoped>
.demo {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  align-items: center;
  justify-content: space-evenly;
  padding: 18px;
  border-radius: 18px;
  background: linear-gradient(
    125deg,
    var(--meowv-os-raised),
    color-mix(in srgb, var(--accent) 18%, var(--meowv-os-raised))
  );
}
.choices {
  display: grid;
  gap: 10px;
  min-width: 170px;
  max-width: 100%;
}
.choices :deep(.meowv-os-select),
.choices .desktop-app-button {
  max-width: 100%;
  justify-content: space-between;
  width: 100%;
  min-height: 38px;
}
.choices .desktop-app-button {
  justify-content: center;
  gap: 6px;
  background: var(--accent);
  color: var(--meowv-os-accent-ink);
  border-radius: var(--radius-control);
  padding: 8px 12px;
  cursor: pointer;
}
@media (pointer: coarse) {
  .choices :deep(.meowv-os-select),
  .choices .desktop-app-button {
    min-height: 44px;
  }
}
.choices button:disabled {
  opacity: 0.7;
}
</style>
