<script setup lang="ts">
import type { MenuEntry } from './contextMenu';
import { StudioIcon } from '@/shared/icons';

defineProps<{
  entries: readonly MenuEntry[];
  expanded?: string;
  remember: (id: string, element: Element | null) => void;
}>();
defineEmits<{ select: [entry: MenuEntry]; hover: [entry: MenuEntry] }>();
</script>

<template>
  <template v-for="(entry, index) in entries" :key="entry.id">
    <div v-if="entry.divider && index > 0" class="mx-2.5 my-1 h-[1px] bg-white/[0.08]" />
    <div
      v-if="entry.grid"
      class="px-3.5 pb-2 pt-1.5"
      role="group"
      :aria-label="entry.label"
      @pointerenter="$emit('hover', entry)"
    >
      <p class="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-white/95">
        <StudioIcon name="layout-grid" variant="line" :size="15" />
        {{ entry.label }}
      </p>
      <div class="grid grid-cols-[repeat(3,3.25rem)] gap-1.5">
        <button
          v-for="option in entry.grid"
          :key="option.id"
          :ref="(element) => remember(option.id, element as Element | null)"
          type="button"
          role="menuitemradio"
          :aria-checked="option.checked"
          :disabled="option.disabled"
          :data-menu-id="option.id"
          class="h-8 rounded-lg text-center text-[13px] font-semibold tabular-nums text-white/95 transition-colors hover:bg-white/25 focus-visible:bg-white/25 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white/70 disabled:opacity-35"
          :class="option.checked ? 'bg-white/25 ring-1 ring-inset ring-white/35' : 'bg-white/10'"
          @click="$emit('select', option)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>
    <button
      v-else
      :ref="(element) => remember(entry.id, element as Element | null)"
      type="button"
      class="studio-control-glow flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-[13px] transition-colors focus-visible:outline-none"
      :class="[
        entry.danger
          ? 'text-red-400 hover:bg-red-500/[0.12] focus-visible:bg-red-500/[0.12]'
          : entry.disabled
            ? 'cursor-not-allowed text-white/30'
            : 'text-white/90 hover:bg-white/[0.12] focus-visible:bg-white/[0.12]',
        expanded === entry.id ? 'bg-white/[0.12]' : '',
      ]"
      :role="entry.checked === undefined ? 'menuitem' : 'menuitemradio'"
      :aria-checked="entry.checked"
      :aria-haspopup="entry.children?.length ? 'menu' : undefined"
      :aria-expanded="entry.children?.length ? expanded === entry.id : undefined"
      :disabled="entry.disabled"
      @pointerenter="(event) => event.pointerType !== 'touch' && $emit('hover', entry)"
      @click="!entry.disabled && $emit('select', entry)"
    >
      <svg
        v-if="entry.icon"
        class="size-3.5 shrink-0"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <path v-for="path in entry.icon" :key="path" :d="path" />
      </svg>
      <span class="flex-1 truncate">{{ entry.label }}</span>
      <StudioIcon
        v-if="entry.checked"
        name="check"
        variant="line"
        :size="13"
        :stroke-width="2.4"
        class="menu-check shrink-0 text-[var(--accent)]"
      />
      <StudioIcon
        v-if="entry.children?.length"
        name="chevron-right"
        variant="line"
        :size="13"
        class="shrink-0 text-white/55"
      />
      <span v-if="entry.hint" class="shrink-0 text-[11px] text-white/30">{{ entry.hint }}</span>
    </button>
  </template>
</template>
