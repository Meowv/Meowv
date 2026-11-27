<script setup lang="ts">
import { computed, ref } from 'vue'
import type { WidgetSize, WidgetType } from '@/types/desktop'
import { WIDGET_CATEGORIES, WIDGET_REGISTRY, type WidgetDefinition } from '../registry/widgetRegistry'

/**
 * Widget gallery.
 *
 * Four categories, exactly the 12 retained widgets, and only the sizes each type really supports
 * (`itTools` and `calculator` are `small` only). The picker is generated from the registry, so a new
 * widget appears here without touching this file.
 */

defineProps<{
  t: (key: string, params?: Record<string, string | number>) => string
}>()

const emit = defineEmits<{
  (event: 'add', payload: { type: WidgetType; size: WidgetSize }): void
  (event: 'cancel'): void
}>()

const activeCategory = ref(WIDGET_CATEGORIES[0]!.id)
const selected = ref<WidgetDefinition | null>(null)
const selectedSize = ref<WidgetSize>('medium')

const visible = computed(() => WIDGET_REGISTRY.filter((definition) => definition.category === activeCategory.value))

function choose(definition: WidgetDefinition): void {
  selected.value = definition
  selectedSize.value = definition.defaultSize
}

function confirm(): void {
  if (!selected.value) return
  emit('add', { type: selected.value.type, size: selectedSize.value })
}
</script>

<template>
  <div class="fixed inset-0 z-[300] flex items-center justify-center p-4">
    <div class="absolute inset-0 animate-fadeIn bg-black/20 backdrop-blur-[2px]" @click="emit('cancel')" />

    <div
      class="animate-scaleIn relative flex max-h-[80vh] w-full max-w-[560px] flex-col overflow-hidden rounded-[1.5rem] border border-white/10 bg-black/30 shadow-[0_30px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl md:rounded-[2rem]"
      role="dialog"
      aria-modal="true"
      :aria-label="t('desktop.addWidget')"
    >
      <div class="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <h2 class="text-[15px] font-semibold text-white">{{ t('desktop.addWidget') }}</h2>
        <button
          type="button"
          class="flex h-8 w-8 items-center justify-center rounded-full bg-black/40 text-white/60 transition-colors hover:bg-black/60 hover:text-white"
          :aria-label="t('common.close')"
          @click="emit('cancel')"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div class="flex gap-1 px-4 pt-3">
        <button
          v-for="category in WIDGET_CATEGORIES"
          :key="category.id"
          type="button"
          class="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] transition-colors"
          :class="category.id === activeCategory ? 'bg-white/15 text-white' : 'text-white/55 hover:bg-white/[0.08]'"
          @click="activeCategory = category.id; selected = null"
        >
          <span>{{ category.icon }}</span>
          <span>{{ t(category.labelKey) }}</span>
        </button>
      </div>

      <div class="grid grid-cols-3 gap-2 overflow-y-auto px-4 py-3 window-content sm:grid-cols-4">
        <button
          v-for="definition in visible"
          :key="definition.type"
          type="button"
          class="flex flex-col items-center gap-1 rounded-xl border p-3 transition-colors"
          :class="
            selected?.type === definition.type
              ? 'border-white/30 bg-white/[0.14]'
              : 'border-white/[0.07] bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.08]'
          "
          @click="choose(definition)"
        >
          <span class="text-[22px] leading-none">{{ definition.icon }}</span>
          <span class="w-full truncate text-center text-[11px] text-white/80">{{ t(definition.labelKey) }}</span>
          <span class="text-[9px] text-white/25">{{ definition.sizes.map(size => t('widget.size.' + size)).join(' / ') }}</span>
        </button>
      </div>

      <div v-if="selected" class="border-t border-white/10 px-6 py-4">
        <div class="mb-3 flex items-center gap-2">
          <span class="text-[12px] text-white/60">{{ t('widget.gallery.size') }}</span>
          <button
            v-for="size in selected.sizes"
            :key="size"
            type="button"
            class="rounded-md px-2.5 py-1 text-[11px] transition-colors"
            :class="size === selectedSize ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-white/50 hover:bg-white/[0.12]'"
            @click="selectedSize = size"
          >
            {{ t('widget.size.' + size) }}
          </button>
        </div>

        <button
          type="button"
          class="w-full rounded-xl border border-white/20 bg-white/10 py-2.5 text-[13px] font-bold text-white shadow-lg transition-colors hover:bg-white/20"
          @click="confirm"
        >
          {{ t('desktop.add') }}
        </button>
      </div>

      <p v-else class="px-6 pb-4 text-center text-[11px] text-white/30">
        {{ t('widget.gallery.hint') }}
      </p>
    </div>
  </div>
</template>
