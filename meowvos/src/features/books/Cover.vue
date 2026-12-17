<script setup lang="ts">
import { watch, ref } from 'vue';
const props = defineProps<{ image?: Blob; title: string; format?: string }>();
const url = ref('');
watch(
  () => props.image,
  (blob, _, cleanup) => {
    url.value = blob ? URL.createObjectURL(blob) : '';
    const src = url.value;
    if (src) cleanup(() => URL.revokeObjectURL(src));
  },
  { immediate: true },
);
</script>

<template>
  <span class="book-cover" :class="{ 'text-cover': !url }" aria-hidden="true">
    <img v-if="url" :src="url" alt="" />
    <template v-else>
      <b>{{ title }}</b>
      <small v-if="format">{{ format.toUpperCase() }}</small>
    </template>
  </span>
</template>

<style scoped>
.book-cover {
  display: grid;
  place-items: center;
  position: relative;
  aspect-ratio: 5 / 7;
  overflow: hidden;
  border-radius: 3px 7px 7px 3px;
  background: var(--meowv-os-tile);
  border: 1px solid var(--meowv-os-divider);
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.text-cover {
  grid-template-rows: 1fr auto;
  padding: 9%;
  padding-inline-start: 12%;
  border-inline-start: 4px solid light-dark(#d8c7aa, #554c40);
  color: light-dark(#453a29, #e9dfd2);
  background: light-dark(#f3ead9, #302b25);
}
.text-cover b {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  font: 600 15px / 1.45 serif;
  overflow-wrap: anywhere;
  text-align: center;
}
.text-cover small {
  font-size: 10px;
  letter-spacing: 0.08em;
}
</style>
