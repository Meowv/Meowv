<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { CONTROL_SPANS, type ControlSize } from '@/domain/controlCenter';
import { UiIcon } from '@/shared/icons';
import GalleryAdd from '@/shared/ui/desktop-window/GalleryAdd.vue';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import ControlTile from './ControlTile.vue';
import { controlCategories, controlDefinitions } from './registry';
import type { ControlRuntime } from './runtime';
import { useControlCenterStore } from './store';

const { runtime } = defineProps<{ runtime: ControlRuntime; dragging: boolean }>();
const emit = defineEmits<{
  close: [];
  add: [id: string, size: ControlSize];
  drag: [event: PointerEvent, id: string, size: ControlSize];
  menu: [event: MouseEvent | KeyboardEvent, id: string, size: ControlSize];
}>();
const store = useControlCenterStore();
const pane = ref<HTMLElement>();
const categories = ['all', ...controlCategories] as const;
const icons = {
  all: 'layout-grid',
  connection: 'wifi',
  appearance: 'sun',
  desktop: 'layout-sidebar',
  media: 'music',
  system: 'settings',
} as const;
const query = ref('');
const category = ref<(typeof controlCategories)[number] | 'all'>('all');
const added = computed(() => new Set(store.items.map((item) => item.controlId)));
const results = computed(() => {
  const tokens = query.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return controlDefinitions.filter((definition) => {
    if (category.value !== 'all' && definition.category !== category.value) return false;
    const haystack = [
      definition.id,
      runtime.t(definition.title),
      runtime.t(`controlCenter.category.${definition.category}`),
      ...(definition.keywords ?? []),
    ]
      .join(' ')
      .toLocaleLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
});

const groups = computed(() =>
  controlCategories
    .map((id) => ({
      id,
      entries: results.value.filter((definition) => definition.category === id),
    }))
    .filter((group) => group.entries.length),
);
function categoryTitle(id: typeof category.value) {
  return runtime.t(id === 'all' ? 'controlCenter.all' : 'controlCenter.category.' + id);
}
watch([query, category], () => {
  if (pane.value) pane.value.scrollTop = 0;
});
</script>

<template>
  <section
    class="control-gallery editor-panel desktop-app-window context-menu-glass"
    :aria-label="runtime.t('controlCenter.edit')"
  >
    <div class="editor-gallery desktop-split" :data-gallery-dragging="dragging || undefined">
      <div class="desktop-split-columns">
        <aside class="desktop-sidebar">
          <DesktopSearch
            v-model="query"
            :label="runtime.t('controlCenter.search')"
            :clear-label="runtime.t('common.clearSearch')"
          />
          <nav
            v-reveal-scrollbar
            class="desktop-nav desktop-app-scroll"
            :aria-label="runtime.t('controlCenter.all')"
          >
            <DesktopSidebarItem
              v-for="entry in categories"
              :key="entry"
              :selected="category === entry"
              @click="category = entry"
            >
              <UiIcon :name="icons[entry]" :size="22" />
              {{ categoryTitle(entry) }}
            </DesktopSidebarItem>
          </nav>
        </aside>
        <div
          ref="pane"
          v-reveal-scrollbar
          class="editor-results desktop-app-scroll"
          data-control-results
        >
          <div :key="category" class="desktop-content-enter">
            <h2 class="desktop-content-title">{{ categoryTitle(category) }}</h2>
            <p v-if="!groups.length" class="desktop-caption mt-6 text-center" role="status">
              {{ runtime.t('controlCenter.noResults') }}
            </p>
            <section v-for="group in groups" :key="group.id" class="control-gallery-group">
              <h3 v-if="category === 'all'">{{ categoryTitle(group.id) }}</h3>
              <div class="control-gallery-entries">
                <div
                  v-for="definition in group.entries"
                  :key="definition.id"
                  class="control-gallery-entry"
                >
                  <header>
                    <h4>{{ runtime.t(definition.title) }}</h4>
                    <span v-if="added.has(definition.id)" :title="runtime.t('controlCenter.added')">
                      <UiIcon name="confirm" :size="14" /><span class="sr-only">{{
                        runtime.t('controlCenter.added')
                      }}</span>
                    </span>
                    <span v-if="!runtime.available(definition)" class="desktop-caption">{{
                      runtime.t('controlCenter.unavailable')
                    }}</span>
                  </header>
                  <div class="control-gallery-previews">
                    <div v-for="size in definition.sizes" :key="size">
                      <div
                        class="control-gallery-preview"
                        :style="{
                          '--span-cols': CONTROL_SPANS[size].cols,
                          '--span-rows': CONTROL_SPANS[size].rows,
                        }"
                      >
                        <ControlTile
                          :definition="definition"
                          :runtime="runtime"
                          :size="size"
                          preview
                        />
                        <GalleryAdd
                          :locate="added.has(definition.id)"
                          :aria-label="
                            runtime.t(
                              added.has(definition.id)
                                ? 'controlCenter.locate'
                                : 'controlCenter.add',
                              { name: runtime.t(definition.title), size: size.replace('x', '×') },
                            )
                          "
                          @pointerdown="
                            (!added.has(definition.id) || definition.supportsMenuBar) &&
                            emit('drag', $event, definition.id, size)
                          "
                          @click="emit('add', definition.id, size)"
                          @contextmenu.stop.prevent="emit('menu', $event, definition.id, size)"
                          @keydown.shift.f10.stop.prevent="
                            emit('menu', $event, definition.id, size)
                          "
                        />
                      </div>
                      <p class="desktop-caption mt-2 text-center font-medium tabular-nums">
                        {{ size.replace('x', '×') }}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
    <footer class="control-gallery-footer">
      <span class="control-gallery-instructions">{{
        runtime.t('controlCenter.instructions')
      }}</span>
      <span class="control-gallery-instructions-narrow">{{
        runtime.t('controlCenter.narrowInstructions')
      }}</span>
      <button type="button" class="editor-done" @click="emit('close')">
        {{ runtime.t('controlCenter.done') }}
      </button>
    </footer>
  </section>
</template>
