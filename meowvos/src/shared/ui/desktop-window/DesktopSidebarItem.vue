<script setup lang="ts">
defineProps<{ selected?: boolean; option?: boolean }>();
</script>

<template>
  <button
    type="button"
    class="desktop-nav-item"
    :role="option ? 'option' : undefined"
    :aria-selected="option ? !!selected : undefined"
    :aria-current="!option && selected ? 'page' : undefined"
  >
    <slot />
  </button>
</template>
