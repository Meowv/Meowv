<script setup lang="ts">
import { onMounted, ref } from 'vue'

const props = defineProps<{ title: string; label: string; fitContent?: boolean }>()
const emit = defineEmits<{ finish: [title: string | null, restoreFocus: boolean] }>()
const draft = ref(props.title)
const input = ref<HTMLInputElement | null>(null)
let finished = false

function finish(title: string | null, restoreFocus: boolean): void {
  if (finished) return
  finished = true
  emit('finish', title, restoreFocus)
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return
  if (event.key === 'Enter' || event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    finish(event.key === 'Enter' ? draft.value : null, true)
  }
}

onMounted(() => {
  input.value?.focus()
  input.value?.select()
})
</script>

<template>
  <input
    ref="input"
    v-model="draft"
    type="text"
    :aria-label="label"
    :size="fitContent ? Math.max(1, Array.from(draft).length) : undefined"
    :class="{ 'rename-fit': fitContent }"
    autocomplete="off"
    data-rename-input
    data-no-drag
    class="min-w-0 rounded-sm border-0 bg-white/[0.07] text-white ring-1 ring-white/25 ring-inset outline-none selection:bg-[#72d565]/30"
    @blur="finish(draft, false)"
    @keydown="onKeydown"
  />
</template>

<style scoped>
.rename-fit {
  field-sizing: content;
}
</style>
