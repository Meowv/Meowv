<script setup lang="ts" generic="T extends string | number">
import { computed, ref } from 'vue'
import ContextMenu from '@/shared/ui/ContextMenu.vue'
import { UiIcon } from '@/shared/icons'

const props = defineProps<{ value: T; options: readonly { value: T; label: string }[]; label: string }>()
const emit = defineEmits<{ change: [value: T] }>()
const anchor = ref<{ x: number; y: number; width: number; trigger: HTMLButtonElement }>()
const entries = computed(() => props.options.map(option => ({
  id: String(option.value), label: option.label, checked: option.value === props.value,
})))

function open(event: Event): void {
  if (anchor.value) return
  const trigger = event.currentTarget as HTMLButtonElement
  const rect = trigger.getBoundingClientRect()
  anchor.value = { x: rect.left, y: rect.bottom + 4, width: rect.width, trigger }
}

function dismiss(event: KeyboardEvent): void {
  if (!anchor.value) return
  event.preventDefault()
  anchor.value = undefined
}

function choose(id: string): void {
  anchor.value = undefined
  const option = props.options.find(option => String(option.value) === id)
  if (option && option.value !== props.value) emit('change', option.value)
}
</script>

<template>
  <button type="button" class="settings-select studio-control-glow" :aria-label="label + '：' + (entries.find(item => item.checked)?.label ?? '')"
    aria-haspopup="menu" :aria-expanded="!!anchor" @click="open" @keydown.down.prevent="open" @keydown.esc="dismiss">
    <span>{{ entries.find(item => item.checked)?.label }}</span>
    <UiIcon name="chevron-right" :size="14" class="settings-select-arrow" />
  </button>
  <Teleport to="body">
    <ContextMenu v-if="anchor" class="settings-select-menu" :entries="entries" :x="anchor.x" :y="anchor.y"
      :return-target="anchor.trigger" :min-width="anchor.width" @select="choose" @close="anchor = undefined" />
  </Teleport>
</template>
