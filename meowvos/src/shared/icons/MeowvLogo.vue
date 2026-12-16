<script setup lang="ts">
const mark = `${import.meta.env.BASE_URL}assets/branding/logo.svg#meowv-mark`;
</script>

<template>
  <svg viewBox="0 0 100 100" fill="currentColor" aria-hidden="true" focusable="false">
    <use :href="mark" />
  </svg>
</template>
