<script setup lang="ts">
import type { MenuEntry } from './contextMenu';
import { AppIcon, UiIcon } from '@/shared/icons';

defineProps<{
  entries: readonly MenuEntry[];
  expanded?: string;
  compact?: boolean;
  remember: (id: string, element: Element | null) => void;
}>();
defineEmits<{ select: [entry: MenuEntry]; hover: [entry: MenuEntry]; action: [id: string] }>();
</script>

<template>
  <template v-for="(entry, index) in entries" :key="entry.id">
    <div
      v-if="entry.divider && index > 0"
      class="mx-2.5 my-1 h-[1px] bg-[var(--meowv-os-divider)]"
    />
    <div
      v-if="entry.grid"
      class="px-3.5 pb-2 pt-1.5"
      role="group"
      :aria-label="entry.label"
      @pointerenter="$emit('hover', entry)"
    >
      <p class="mb-1.5 flex items-center gap-2 font-semibold text-[var(--text)]">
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
          class="meowv-os-menu-item flex h-8 items-center justify-center gap-1 rounded-lg tabular-nums text-[var(--text)] transition-colors disabled:opacity-35"
          @click="$emit('select', option)"
        >
          {{ option.label }}
          <UiIcon
            v-if="option.checked"
            name="confirm"
            :size="10"
            :stroke="2.5"
            class="shrink-0 text-[var(--meowv-os-accent)]"
          />
        </button>
      </div>
    </div>
    <div v-else role="presentation" :class="entry.sideAction ? 'menu-action-row' : 'contents'">
      <button
        :ref="(element) => remember(entry.id, element as Element | null)"
        type="button"
        class="meowv-os-menu-item flex w-full items-center text-left transition-colors focus-visible:outline-none"
        :class="[
          compact ? 'min-h-7 gap-2 rounded-md px-2 py-1' : 'gap-3 rounded-lg px-4 py-2.5',
          entry.sideAction && 'min-w-0',
          { 'meowv-os-menu-item--danger': entry.danger },
        ]"
        :role="
          entry.checked === undefined
            ? 'menuitem'
            : entry.checkbox
              ? 'menuitemcheckbox'
              : 'menuitemradio'
        "
        :aria-checked="entry.checked"
        :aria-haspopup="entry.children?.length ? 'menu' : undefined"
        :aria-expanded="entry.children?.length ? expanded === entry.id : undefined"
        :disabled="entry.disabled"
        :data-menu-id="entry.id"
        @pointerenter="(event) => event.pointerType !== 'touch' && $emit('hover', entry)"
        @click="!entry.disabled && $emit('select', entry)"
      >
        <span
          class="grid shrink-0 place-items-center"
          :class="compact ? 'size-[15px]' : 'size-4'"
          aria-hidden="true"
        >
          <AppIcon v-if="entry.appIcon" :name="entry.appIcon" :size="compact ? 15 : 16" />
          <UiIcon v-else-if="entry.icon" :name="entry.icon" :size="compact ? 15 : 16" />
        </span>
        <span class="min-w-0 flex-1 truncate" :title="entry.sideAction ? entry.label : undefined">{{
          entry.label
        }}</span>
        <UiIcon
          v-if="entry.checked"
          name="confirm"
          :size="12"
          :stroke="2"
          class="menu-check shrink-0 text-[var(--meowv-os-accent)]"
        />
        <UiIcon
          v-if="entry.children?.length"
          name="chevron-right"
          :size="12"
          class="shrink-0 text-[var(--text-muted)]"
        />
        <span
          v-if="entry.hint"
          class="shrink-0 text-(length:--text-caption-size) font-normal text-[var(--text-muted)]"
          >{{ entry.hint }}</span
        >
      </button>
      <button
        v-if="entry.sideAction"
        :ref="(element) => remember(entry.sideAction!.id, element as Element | null)"
        type="button"
        role="menuitem"
        class="meowv-os-menu-item menu-side-action flex shrink-0 items-center justify-center rounded-md"
        :aria-label="entry.sideAction.label"
        :title="entry.sideAction.label"
        :data-menu-side-action="entry.sideAction.id"
        @click.stop="$emit('action', entry.sideAction.id)"
      >
        <UiIcon :name="entry.sideAction.icon" :size="16" aria-hidden="true" />
      </button>
    </div>
  </template>
</template>

<style scoped>
.menu-action-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
}
.menu-side-action {
  width: var(--control-size-compact);
  min-height: var(--control-size-compact);
  color: var(--text-secondary);
}
@media (hover: hover) and (pointer: fine) {
  .menu-side-action {
    opacity: 0;
    pointer-events: none;
  }
  .menu-action-row:is(:hover, :focus-within) .menu-side-action {
    opacity: 1;
    pointer-events: auto;
  }
}
@media (any-pointer: coarse) {
  .menu-side-action {
    width: var(--control-size-touch);
    min-height: var(--control-size-touch);
    opacity: 1;
    pointer-events: auto;
  }
}
.meowv-os-menu-item {
  font-size: var(--text-control-size);
  font-weight: var(--font-weight-medium);
  line-height: var(--leading-control);
}
.meowv-os-menu-item:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.meowv-os-menu-item:hover:not(:disabled) {
  background-color: var(--meowv-os-accent-hover);
}
.meowv-os-menu-item[aria-checked='true']:not(:disabled) {
  background-color: var(--meowv-os-selected);
}
.meowv-os-menu-item:focus-visible:not(:disabled),
.meowv-os-menu-item[aria-expanded='true']:not(:disabled) {
  background-color: var(--meowv-os-focus);
}
.meowv-os-menu-item--danger {
  color: var(--meowv-os-danger);
}
.meowv-os-menu-item--danger:is(:hover, :focus-visible):not(:disabled) {
  background-color: var(--meowv-os-danger-bg);
}
/* 光带只画在当前行的底色上，不遮挡文字，也不为每行添加滤镜。 */
.meowv-os-menu-item:enabled:is(:hover, :focus-visible, [aria-expanded='true']) {
  background-image: var(--menu-glass-glint, none);
  background-repeat: no-repeat;
  background-size: 135% 100%;
  background-position: 50% 0;
}
@media (hover: hover) and (pointer: fine) and (update: fast) and (prefers-reduced-motion: no-preference) {
  .meowv-os-menu-item:enabled:hover {
    animation: menu-glint-in 280ms var(--system-overlay-ease);
  }
}
@keyframes menu-glint-in {
  from {
    background-position: 190% 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .meowv-os-menu-item {
    transition: none;
  }
}
@media (forced-colors: active) {
  .meowv-os-menu-item:enabled:is(:hover, :focus-visible, [aria-expanded='true']) {
    forced-color-adjust: none;
    background: Highlight;
    color: HighlightText;
  }
}
@media (pointer: coarse) {
  .meowv-os-menu-item {
    min-height: var(--control-size-touch);
  }
}
</style>
