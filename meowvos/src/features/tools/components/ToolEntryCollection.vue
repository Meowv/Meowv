<script setup lang="ts">
import { activeLocale, intlLocale, defaultT, type Translate } from '@/i18n';
import { ref } from 'vue';
import { UiIcon } from '@/shared/icons';
import type { UiIconName } from '@/shared/icons/types';
import type { Tool } from '../catalog';
import type { ToolViewMode } from '../session/usage';
import { actionIcon } from '../session/actionIcons';

type EntryRow = {
  key: string;
  tool: Tool;
  action: string;
  label: string;
  time: number;
};

type CollectionKind = 'search' | 'home' | 'recent' | 'favorites';

const props = defineProps<{
  kind: CollectionKind;
  rows: EntryRow[];
  layout: ToolViewMode;
  favorites: Set<string>;
  dirty?: Set<string>;
  heading: string;
  t: Translate;
}>();

const emit = defineEmits<{
  'update:layout': [value: ToolViewMode];
  open: [tool: Tool, action: string];
  toggleFav: [key: string];
  removeRecent: [key?: string];
  move: [key: string, to: number];
  rowContextMenu: [row: EntryRow, event: MouseEvent];
  clearQuery: [];
  browseAll: [];
}>();

const dragged = ref('');

function headingOf(row: EntryRow): string {
  return props.kind === 'search' ? row.action || row.label : row.tool.title;
}

function subtitleOf(row: EntryRow): string {
  if (props.kind === 'search')
    return row.action ? row.tool.title : props.t('tools.desc.' + row.tool.id);
  return row.action || props.t('tools.desc.' + row.tool.id);
}

function formatTime(time: number): string {
  return new Date(time).toLocaleString(intlLocale(activeLocale.value), {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function emptyIcon(): UiIconName {
  if (props.kind === 'search') return 'search';
  return props.kind === 'recent' ? 'clock' : 'star';
}

function emptyText(): string {
  if (props.kind === 'search') return props.t('tools.emptySearch');
  if (props.kind === 'recent') return props.t('tools.emptyRecent');
  return props.t('tools.emptyFavorites');
}

function favLabel(row: EntryRow): string {
  const active = props.favorites.has(row.key);
  if (props.kind === 'search' || props.kind === 'home') {
    const base = active ? props.t('tools.removeFavorite') : props.t('tools.addFavorite');
    return base + '：' + row.tool.title;
  }
  return (
    (active ? defaultT('tools.removeFavorite') : defaultT('tools.favorite')) +
    row.tool.title +
    row.action
  );
}

function onContextMenu(event: MouseEvent, row: EntryRow): void {
  if (props.kind !== 'recent') return;
  event.preventDefault();
  emit('rowContextMenu', row, event);
}
</script>

<template>
  <header class="tools-page-header">
    <h1 class="desktop-content-title">{{ heading }}</h1>
    <span class="desktop-caption tabular-nums">{{ rows.length }}</span>
    <div class="tools-view-switch seg" role="group" :aria-label="t('tools.viewLayout')">
      <button
        type="button"
        :aria-pressed="layout === 'card'"
        :title="t('tools.cardView')"
        :aria-label="t('tools.cardView')"
        @click="emit('update:layout', 'card')"
      >
        <UiIcon name="layout-grid" :size="15" />
      </button>
      <button
        type="button"
        :aria-pressed="layout === 'list'"
        :title="t('tools.listView')"
        :aria-label="t('tools.listView')"
        @click="emit('update:layout', 'list')"
      >
        <UiIcon name="list" :size="15" />
      </button>
    </div>
  </header>

  <div v-if="rows.length" :class="layout === 'card' ? 'tools-grid' : 'tools-list'">
    <div
      v-for="(row, i) in rows"
      :key="row.key"
      class="tools-card"
      :draggable="kind === 'favorites'"
      @dragstart="dragged = row.key"
      @dragend="dragged = ''"
      @dragover.prevent
      @drop.prevent="emit('move', dragged, i)"
      @contextmenu="onContextMenu($event, row)"
    >
      <button
        type="button"
        class="tools-card-open"
        :data-card-tool="row.tool.id"
        @click="emit('open', row.tool, row.action)"
      >
        <span class="tools-card-icon"
          ><UiIcon :name="actionIcon(row.tool.id, row.action, row.tool.icon)" :size="20"
        /></span>
        <span class="tools-card-text">
          <strong>
            {{ headingOf(row) }}
            <span v-if="kind === 'home' && dirty?.has(row.tool.id)" class="tools-continue">{{
              t('tools.continue')
            }}</span>
          </strong>
          <small>{{ subtitleOf(row) }}</small>
        </span>
        <time v-if="kind === 'recent' && row.time" class="tools-time">{{
          formatTime(row.time)
        }}</time>
      </button>
      <button
        v-if="kind === 'favorites' && layout === 'list' && i"
        type="button"
        class="move-fav"
        :aria-label="defaultT('tools.moveUp') + row.tool.title + row.action"
        :title="defaultT('tools.moveUp') + row.tool.title + row.action"
        @click="emit('move', row.key, i - 1)"
      >
        <UiIcon name="arrow-up" :size="16" />
      </button>
      <button
        type="button"
        class="tools-fav-btn"
        :aria-label="favLabel(row)"
        :title="favLabel(row)"
        :aria-pressed="favorites.has(row.key)"
        @click="emit('toggleFav', row.key)"
      >
        <UiIcon :name="favorites.has(row.key) ? 'star-filled' : 'star'" :size="16" />
      </button>
      <button
        v-if="kind === 'recent'"
        type="button"
        class="tools-fav-btn tools-remove-recent"
        :aria-label="defaultT('tools.removeEntry') + row.tool.title + row.action"
        :title="defaultT('tools.removeEntry') + row.tool.title + row.action"
        @click="emit('removeRecent', row.key)"
      >
        <UiIcon name="close" :size="16" />
      </button>
    </div>
  </div>

  <div v-else class="tools-empty">
    <UiIcon :name="emptyIcon()" :size="26" />
    <p>{{ emptyText() }}</p>
    <button v-if="kind === 'search'" type="button" @click="emit('clearQuery')">
      {{ t('common.clearSearch') }}
    </button>
    <button v-else type="button" @click="emit('browseAll')">{{ t('tools.browseAll') }}</button>
  </div>

  <div v-if="kind === 'recent' && rows.length" class="tools-clear-bar">
    <button type="button" class="tools-clear-recent" @click="emit('removeRecent')">
      {{ t('tools.clearRecent') }}
    </button>
  </div>
</template>
