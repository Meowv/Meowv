<script setup lang="ts">
import type { Translate } from '@/i18n';

defineProps<{
  entries: readonly {
    key: string;
    windowId: string;
    icon: string;
    title: string;
    minimized: boolean;
  }[];
  activeId?: string;
  t: Translate;
}>();

const emit = defineEmits<{ activate: [id: string] }>();
</script>

<template>
  <nav
    class="window-dock pointer-events-none absolute inset-x-0 flex justify-center px-3"
    :aria-label="t('window.dock')"
    data-window-dock
    @contextmenu.prevent.stop
  >
    <ul
      class="window-dock-tray pointer-events-auto flex min-w-0 max-w-full items-center gap-1.5 overflow-x-auto rounded-[22px] border border-white/15 bg-black/50 px-1.5 py-1 shadow-[0_2px_28px_rgba(0,0,0,0.45)] backdrop-blur-xl"
    >
      <li v-for="entry in entries" :key="entry.key" class="shrink-0">
        <button
          type="button"
          class="group relative flex h-11 w-11 items-center justify-center rounded-xl text-xl transition-colors hover:bg-white/15 focus-visible:bg-white/15 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/75 motion-reduce:transition-none"
          :class="activeId === entry.windowId ? 'bg-white/10' : ''"
          :data-dock-window="entry.windowId"
          :data-dock-item="entry.key"
          :data-dock-minimized="entry.minimized ? '' : undefined"
          :aria-label="
            t(entry.minimized ? 'window.restoreFromDock' : 'window.activateFromDock', {
              title: entry.title,
            })
          "
          :aria-controls="entry.windowId"
          :aria-current="activeId === entry.windowId ? 'true' : undefined"
          :title="
            t(entry.minimized ? 'window.restoreFromDock' : 'window.activateFromDock', {
              title: entry.title,
            })
          "
          @click="emit('activate', entry.windowId)"
        >
          <span aria-hidden="true" :class="entry.minimized ? 'opacity-65' : ''">{{
            entry.icon
          }}</span>
          <span
            aria-hidden="true"
            class="absolute bottom-0.5 h-1 w-1 rounded-full"
            :class="entry.minimized ? 'ring-1 ring-white/65' : 'bg-white/80'"
          />
        </button>
      </li>
    </ul>
  </nav>
</template>

<style scoped>
.window-dock {
  bottom: calc(0.5rem + env(safe-area-inset-bottom, 0px));
}

.window-dock-tray {
  scrollbar-width: none;
}
</style>
