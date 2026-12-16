<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue';
const props = defineProps<{
  kind: 'loading' | 'empty' | 'error';
  title: string;
  actionLabel?: string;
}>();
const emit = defineEmits<{ action: [] }>();
const showSkeleton = ref(false);
let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => props.kind,
  (kind) => {
    clearTimeout(timer);
    showSkeleton.value = false;
    if (kind === 'loading')
      timer = setTimeout(() => {
        showSkeleton.value = true;
      }, 150);
  },
  { immediate: true },
);
onBeforeUnmount(() => clearTimeout(timer));
</script>
<template>
  <div class="media-content-state" :aria-busy="kind === 'loading' || undefined">
    <span role="status">{{ title }}</span>
    <div v-if="kind === 'loading' && showSkeleton" class="media-skeleton" aria-hidden="true">
      <div v-for="row in 6" :key="row"><i /><span /></div>
    </div>
    <button
      v-if="actionLabel && kind !== 'loading'"
      type="button"
      class="meowv-os-secondary-button"
      @click="emit('action')"
    >
      {{ actionLabel }}
    </button>
  </div>
</template>
<style scoped>
.media-content-state {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-3);
  min-height: 180px;
  padding: var(--space-4);
  color: var(--text-muted);
  font-size: var(--text-control-size);
  text-align: center;
}
.media-skeleton {
  display: grid;
  width: 100%;
  gap: 2px;
}
.media-skeleton > div {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 52px;
}
.media-skeleton i {
  width: 38px;
  height: 38px;
  border-radius: 8px;
  background: var(--meowv-os-control);
}
.media-skeleton span {
  width: 60%;
  height: 12px;
  border-radius: 4px;
  background: var(--meowv-os-control);
}
</style>
