<script setup lang="ts">
defineProps<{ loading?: boolean }>();
</script>
<template>
  <div class="media-app-container">
    <div class="media-app-layout">
      <aside class="media-app-sidebar"><slot name="sidebar" /></aside>
      <section class="media-app-main">
        <header class="media-app-toolbar"><slot name="toolbar" /></header>
        <div class="media-app-body" :aria-busy="loading || undefined"><slot /></div>
      </section>
      <div class="media-app-footer"><slot name="player" /></div>
    </div>
  </div>
</template>
<style scoped>
.media-app-container {
  container: media-app / inline-size;
  width: 100%;
  height: 100%;
  min-height: 0;
  min-width: 0;
}
.media-app-layout {
  display: grid;
  grid-template-columns: 192px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr) auto;
  height: 100%;
  min-height: 0;
  color: var(--text);
  background: var(--surface);
}
.media-app-sidebar {
  min-width: 0;
  min-height: 0;
  border-inline-end: 1px solid var(--meowv-os-divider);
  background: var(--meowv-os-tile);
}
.media-app-main {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
}
.media-app-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 52px;
  padding: 8px 16px;
  border-bottom: 1px solid var(--meowv-os-divider);
}
.media-app-body {
  min-width: 0;
  min-height: 0;
  overflow: hidden;
}
.media-app-footer {
  grid-column: 1 / -1;
  min-width: 0;
}
.media-app-container :deep(button:focus-visible),
.media-app-container :deep(input:focus-visible) {
  outline: 2px solid var(--meowv-os-focus);
  outline-offset: 2px;
}
@container media-app (max-width:720px) {
  .media-app-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto minmax(0, 1fr) auto;
  }
  .media-app-sidebar {
    border-inline-end: 0;
    border-bottom: 1px solid var(--meowv-os-divider);
  }
  .media-app-toolbar {
    padding: 8px 12px;
  }
}
</style>
