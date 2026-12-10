<script setup lang="ts">
import { computed, ref } from 'vue';
import { CONTROL_SPANS, type ControlSize } from '@/domain/controlCenter';
import { UiIcon } from '@/shared/icons';
import DesktopSearch from '@/shared/ui/desktop-window/DesktopSearch.vue';
import DesktopSidebarItem from '@/shared/ui/desktop-window/DesktopSidebarItem.vue';
import { vRevealScrollbar } from '@/shared/ui/desktop-window/revealScrollbar';
import ControlTile from './ControlTile.vue';
import { controlCategories, controlDefinitions } from './registry';
import type { ControlRuntime } from './runtime';
import { useControlCenterStore } from './store';

const { runtime } = defineProps<{ runtime: ControlRuntime }>();
const emit = defineEmits<{
  close: [];
  add: [id: string, size: ControlSize];
  drag: [event: PointerEvent, id: string, size: ControlSize];
  menu: [event: MouseEvent | KeyboardEvent, id: string, size: ControlSize];
}>();
const store = useControlCenterStore();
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
</script>

<template>
  <section class="control-gallery" :aria-label="runtime.t('controlCenter.edit')">
    <div class="control-gallery-body">
      <aside class="control-gallery-sidebar">
        <DesktopSearch
          v-model="query"
          :label="runtime.t('controlCenter.search')"
          :clear-label="runtime.t('common.clearSearch')"
        />
        <nav
          v-reveal-scrollbar
          class="control-gallery-categories"
          :aria-label="runtime.t('controlCenter.all')"
        >
          <DesktopSidebarItem :selected="category === 'all'" @click="category = 'all'">
            {{ runtime.t('controlCenter.all') }}
          </DesktopSidebarItem>
          <DesktopSidebarItem
            v-for="entry in controlCategories"
            :key="entry"
            :selected="category === entry"
            @click="category = entry"
          >
            {{ runtime.t('controlCenter.category.' + entry) }}
          </DesktopSidebarItem>
        </nav>
      </aside>
      <div v-reveal-scrollbar class="control-gallery-results" data-control-results>
        <p v-if="!results.length" role="status">{{ runtime.t('controlCenter.noResults') }}</p>
        <section v-for="definition in results" :key="definition.id" class="control-gallery-group">
          <header>
            <h3>{{ runtime.t(definition.title) }}</h3>
            <span v-if="added.has(definition.id)">{{ runtime.t('controlCenter.added') }}</span>
            <span v-if="!runtime.available(definition)">{{
              runtime.t('controlCenter.unavailable')
            }}</span>
          </header>
          <div class="control-gallery-previews">
            <div
              v-for="size in definition.sizes"
              :key="size"
              role="button"
              tabindex="0"
              class="control-gallery-preview"
              :style="{
                '--span-cols': CONTROL_SPANS[size].cols,
                '--span-rows': CONTROL_SPANS[size].rows,
              }"
              :aria-label="
                runtime.t('controlCenter.add', { name: runtime.t(definition.title), size })
              "
              :aria-disabled="added.has(definition.id) || undefined"
              @pointerdown="emit('drag', $event, definition.id, size)"
              @click="emit('add', definition.id, size)"
              @keydown.enter.stop.prevent="emit('add', definition.id, size)"
              @keydown.space.stop.prevent="emit('add', definition.id, size)"
              @contextmenu.stop.prevent="emit('menu', $event, definition.id, size)"
              @keydown.shift.f10.stop.prevent="emit('menu', $event, definition.id, size)"
            >
              <ControlTile :definition="definition" :runtime="runtime" :size="size" preview />
            </div>
          </div>
        </section>
      </div>
    </div>
    <footer class="control-gallery-footer">
      <span class="control-gallery-instructions">{{
        runtime.t('controlCenter.instructions')
      }}</span>
      <span class="control-gallery-instructions-narrow">{{
        runtime.t('controlCenter.narrowInstructions')
      }}</span>
      <button
        v-if="store.canUndo"
        type="button"
        class="control-undo"
        :aria-label="runtime.t('controlCenter.undo')"
        :title="runtime.t('controlCenter.undo')"
        @click="store.undo()"
      >
        <UiIcon name="undo" :size="17" />
      </button>
      <button
        type="button"
        class="control-undo"
        :aria-label="runtime.t('controlCenter.reset')"
        :title="runtime.t('controlCenter.reset')"
        @click="store.reset()"
      >
        <UiIcon name="refresh" :size="16" />
      </button>
      <button type="button" class="control-done" @click="emit('close')">
        {{ runtime.t('controlCenter.done') }}
      </button>
    </footer>
  </section>
</template>
