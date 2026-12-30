<script setup lang="ts">
import type { WidgetSize } from '@/domain/desktop';
import type { Translate } from '@/i18n';
import { WidgetGallery, WidgetRenderer, type WidgetSelection } from '@/features/widgets';
import DesktopWidgetTile from '../items/DesktopWidgetTile.vue';

defineProps<{
  t: Translate;
  language: string;
  timeZone?: string;
  pixelSize: (size: WidgetSize) => { width: number; height: number };
  dragging: boolean;
  lastAdded: WidgetSelection | null;
  collapsible?: boolean;
  appId?: string;
}>();

const emit = defineEmits<{
  chooseNote: [selection: WidgetSelection];
  add: [selection: WidgetSelection, event: MouseEvent];
  grab: [selection: WidgetSelection, event: PointerEvent];
}>();
</script>

<template>
  <WidgetGallery
    :t="t"
    :pixel-size="pixelSize"
    :dragging="dragging"
    :last-added="lastAdded"
    :collapsible="collapsible"
    :app-id="appId"
    @choose-note="emit('chooseNote', $event)"
    @add="(selection, event) => emit('add', selection, event)"
    @grab="(selection, event) => emit('grab', selection, event)"
  >
    <template #preview="{ item }">
      <DesktopWidgetTile
        :item="item"
        preview
        class="gallery-tile-content absolute top-0 left-0 origin-top-left"
        aria-hidden="true"
        inert
      >
        <WidgetRenderer :item="item" :language="language" :time-zone="timeZone" :t="t" preview />
      </DesktopWidgetTile>
    </template>
  </WidgetGallery>
</template>
