<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import {
  UI_TEXT_SIZES,
  usePreferencesStore,
  availableFonts,
  type UiFont,
} from '@/features/preferences';
import SettingsSelect from '@/shared/ui/MeowvOSSelect.vue';

const emit = defineEmits<{ save: [operation: () => Promise<boolean>] }>();
const settings = usePreferencesStore();
const t = settings.t;
const sizes = computed(() =>
  UI_TEXT_SIZES.map((value) => ({ value, label: t('settings.type.' + value) })),
);
const installed = ref<{ value: UiFont; label: string }[]>([]);
const options = computed(() => [
  { value: 'system' as const, label: t('settings.type.system') },
  ...installed.value,
]);
const selection = computed(
  () => options.value.find((item) => item.value === settings.uiFont)?.value ?? 'system',
);
onMounted(async () => {
  installed.value = await availableFonts();
});
</script>

<template>
  <div id="setting-general-text-size" class="settings-row">
    <span>{{ t('settings.type.size') }}</span>
    <SettingsSelect
      :label="t('settings.type.size')"
      :value="settings.uiTextSize"
      :options="sizes"
      @change="(value) => emit('save', () => settings.setUiTextSize(value))"
    />
  </div>
  <div v-if="installed.length" class="settings-row">
    <span>{{ t('settings.type.font') }}</span>
    <SettingsSelect
      :label="t('settings.type.font')"
      :value="selection"
      :options="options"
      @change="(value) => emit('save', () => settings.setUiFont(value))"
    />
  </div>
</template>
