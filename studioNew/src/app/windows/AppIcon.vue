<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ icon: string }>();
const surfaces: Record<string, string> = {
  '🌍': 'linear-gradient(150deg, #51b4ea, #3476ce 64%, #2757ac)',
  '🌤️': 'linear-gradient(150deg, #88cefa, #4d9cdc 65%, #477abc)',
  '📅': 'linear-gradient(180deg, #f4757d 0%, #e65c69 22%, #fafbfc 23%, #dce4ec 100%)',
  '🕐': 'linear-gradient(150deg, #f9fafc, #d5dfe8)',
  '🧮': 'linear-gradient(150deg, #606772, #363d49 75%)',
  '📝': 'linear-gradient(180deg, #f9d961 0%, #eec747 22%, #fff9df 23%, #e9ddb2 100%)',
  '⚙️': 'linear-gradient(150deg, #d0d7df, #818e9f)',
};
const background = computed(
  () => surfaces[props.icon] ?? 'linear-gradient(150deg, #8f9bb1, #606d86)',
);
</script>

<template>
  <span aria-hidden="true" class="studio-app-icon" :style="{ background }">{{ icon }}</span>
</template>

<style scoped>
.studio-app-icon {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: var(--app-icon-size, 48px);
  height: var(--app-icon-size, 48px);
  border-radius: 27%;
  font-size: calc(var(--app-icon-size, 48px) * 0.64);
  line-height: 1;
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 42%),
    0 3px 7px rgb(15 24 42 / 22%);
  text-shadow: 0 1px 2px rgb(0 0 0 / 12%);
  user-select: none;
}
</style>
