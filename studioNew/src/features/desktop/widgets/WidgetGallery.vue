<script setup lang="ts">
import { computed, ref } from 'vue'
import type { WidgetSize, WidgetType } from '@/types/desktop'
import { WIDGET_CATEGORIES, WIDGET_REGISTRY, type WidgetDefinition } from '../registry/widgetRegistry'
import StudioModal from '@/shared/components/StudioModal.vue'

/**
 * Widget gallery.
 *
 * Four categories, exactly the 11 retained widgets, and only the sizes each type really supports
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
  <StudioModal
    :title="selected ? t(selected.labelKey) : t('desktop.addWidget')"
    :close-label="t('common.close')"
    :max-width="640"
    max-height="calc(100vh - 3rem)"
    fullscreen-on-mobile
    @close="emit('cancel')"
  >
    <div class="flex h-full min-h-0 flex-col bg-gradient-to-br from-white/[0.02] to-transparent">
      <div class="min-h-0 flex-1 overflow-y-auto p-5 window-content sm:p-6 md:p-8">
        <div v-if="!selected" class="animate-fadeIn">
          <h3 class="mb-1 text-xl font-bold text-white">{{ t('desktop.addWidget') }}</h3>
          <p class="mb-5 text-[13px] text-white/45">{{ t('widget.gallery.hint') }}</p>

          <div class="flex min-h-[340px] flex-col gap-3 md:flex-row">
            <div class="no-scrollbar flex shrink-0 gap-1 overflow-x-auto md:w-[136px] md:flex-col">
              <button
                v-for="category in WIDGET_CATEGORIES"
                :key="category.id"
                type="button"
                class="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3 py-2.5 text-left text-[12px] font-medium transition-all md:w-full"
                :class="category.id === activeCategory ? 'bg-white/10 text-white shadow-sm' : 'text-white/40 hover:bg-white/5 hover:text-white/70'"
                @click="activeCategory = category.id; selected = null"
              >
                <span class="text-[15px]">{{ category.icon }}</span>
                <span>{{ t(category.labelKey) }}</span>
              </button>
            </div>

            <div class="min-w-0 flex-1 overflow-hidden rounded-xl border border-white/10 bg-black/40">
              <button
                v-for="(definition, index) in visible"
                :key="definition.type"
                type="button"
                class="group flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-white/5"
                :class="index < visible.length - 1 ? 'border-b border-white/5' : ''"
                @click="choose(definition)"
              >
                <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-[22px]">
                  {{ definition.icon }}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[14px] font-medium text-white/90">{{ t(definition.labelKey) }}</span>
                  <span class="mt-0.5 block truncate text-[11px] text-white/35">
                    {{ definition.sizes.map(size => t('widget.size.' + size)).join(' / ') }}
                  </span>
                </span>
                <svg class="h-3.5 w-3.5 shrink-0 text-white/20 transition-colors group-hover:text-white/60" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="m9 18 6-6-6-6" />
                </svg>
              </button>
            </div>
          </div>
        </div>

        <div v-else class="animate-fadeIn space-y-5">
          <button
            type="button"
            class="flex items-center gap-1.5 text-[13px] font-medium text-[#72d565] transition-colors hover:text-[#5bb84f]"
            @click="selected = null"
          >
            <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="m15 18-6-6 6-6" />
            </svg>
            {{ t('widget.gallery.back') }}
          </button>

          <div>
            <span class="studio-section-label">{{ t('widget.gallery.size') }}</span>
            <div class="overflow-hidden rounded-xl border border-white/10 bg-black/40">
              <button
                v-for="(size, index) in selected.sizes"
                :key="size"
                type="button"
                class="flex w-full items-center justify-between px-5 py-4 text-[14px] font-medium transition-colors"
                :class="[
                  index < selected.sizes.length - 1 ? 'border-b border-white/5' : '',
                  selectedSize === size ? 'bg-white/5 text-white/90' : 'text-white/50 hover:bg-white/5 hover:text-white/90',
                ]"
                @click="selectedSize = size"
              >
                <span>{{ t('widget.size.' + size) }}</span>
                <span v-if="selectedSize === size" class="text-[#72d565]">✓</span>
              </button>
            </div>
          </div>

          <div class="rounded-xl border border-white/[0.06] bg-black/20 p-4">
            <div class="flex items-center gap-3">
              <span class="flex h-10 w-10 items-center justify-center rounded-xl bg-white/[0.06] text-[24px]">{{ selected.icon }}</span>
              <div class="min-w-0">
                <p class="truncate text-[14px] font-semibold text-white/90">{{ t(selected.labelKey) }}</p>
                <p class="mt-0.5 text-[11px] text-white/40">
                  {{ selected.sizes.map(size => t('widget.size.' + size)).join(' / ') }}
                </p>
              </div>
            </div>
          </div>

          <button type="button" class="studio-primary-button w-full" @click="confirm">
            {{ t('desktop.add') }}
          </button>
        </div>
      </div>
    </div>
  </StudioModal>
</template>
