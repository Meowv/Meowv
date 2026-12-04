<script setup lang="ts">
import type { MenuEntry } from './contextMenu';
import { UiIcon } from '@/shared/icons';

defineProps<{
  entries: readonly MenuEntry[];
  expanded?: string;
  remember: (id: string, element: Element | null) => void;
}>();
defineEmits<{ select: [entry: MenuEntry]; hover: [entry: MenuEntry] }>();
</script>

<template>
  <template v-for="(entry, index) in entries" :key="entry.id">
    <div v-if="entry.divider && index > 0" class="mx-2.5 my-1 h-[1px] bg-[var(--studio-divider)]" />
    <div
      v-if="entry.grid"
      class="px-3.5 pb-2 pt-1.5"
      role="group"
      :aria-label="entry.label"
      @pointerenter="$emit('hover', entry)"
    >
      <p class="mb-1.5 flex items-center gap-2 text-[13px] font-semibold text-[var(--text)]">
        <UiIcon name="layout-grid" :size="15" />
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
          class="h-8 rounded-lg text-center text-[13px] font-semibold tabular-nums text-[var(--text)] studio-menu-item transition-colors disabled:opacity-35"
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
      class="studio-menu-item flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-left text-[13px] transition-colors focus-visible:outline-none"
      :class="{ 'studio-menu-item--danger': entry.danger }"
      :role="entry.checked === undefined ? 'menuitem' : 'menuitemradio'"
      :aria-checked="entry.checked"
      :aria-haspopup="entry.children?.length ? 'menu' : undefined"
      :aria-expanded="entry.children?.length ? expanded === entry.id : undefined"
      :disabled="entry.disabled"
      @pointerenter="(event) => event.pointerType !== 'touch' && $emit('hover', entry)"
      @click="!entry.disabled && $emit('select', entry)"
    >
      <span class="grid size-4 shrink-0 place-items-center" aria-hidden="true">
        <UiIcon v-if="entry.icon" :name="entry.icon" :size="16" />
      </span>
      <span class="flex-1 truncate">{{ entry.label }}</span>
      <UiIcon
        v-if="entry.checked"
        name="confirm"
        :size="12"
        :stroke="2"
        class="menu-check shrink-0 text-[var(--studio-accent)]"
      />
      <UiIcon
        v-if="entry.children?.length"
        name="chevron-right"
        :size="12"
        class="shrink-0 text-[var(--text-muted)]"
      />
      <span v-if="entry.hint" class="shrink-0 text-[11px] text-[var(--text-muted)]">{{ entry.hint }}</span>
    </button>
  </template>
</template>

<style scoped>
.studio-menu-item:disabled { opacity: 0.5; cursor: not-allowed; }
.studio-menu-item:hover:not(:disabled) { background: var(--studio-accent-hover); }
.studio-menu-item:is([aria-checked='true'], [aria-expanded='true']) { background: var(--studio-selected); }
.studio-menu-item:focus-visible { background: var(--studio-focus); }
.studio-menu-item--danger { color: var(--studio-danger); }
.studio-menu-item--danger:is(:hover, :focus-visible):not(:disabled) { background: var(--studio-danger-bg); }
</style>
