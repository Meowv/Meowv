<script setup lang="ts">
import { watch, ref } from 'vue';
const props = defineProps<{ image?: Blob; title: string }>();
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
  <span class="book-cover"
    ><img v-if="url" :src="url" alt="" /><b v-else>{{ title }}</b></span
  >
</template>
<style scoped>
.book-cover {
  display: grid;
  place-items: center;
  position: relative;
  aspect-ratio: 5/7;
  overflow: hidden;
  border-radius: 3px 7px 7px 3px;
  background: linear-gradient(145deg, #8d442f, #cc8451);
  color: #fff1dc;
  box-shadow: 0 7px 14px #28170d2e;
}
.book-cover:after {
  content: '';
  position: absolute;
  inset: 0;
  box-shadow:
    inset 2px 0 2px #fff5,
    inset 6px 0 5px #0002;
  pointer-events: none;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
b {
  font: 600 15px serif;
  padding: 12%;
  overflow-wrap: anywhere;
}
</style>
