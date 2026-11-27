<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { evaluate, formatNumber } from '../utils/calc'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ t: (key: string) => string }>()

const BASIC_KEYS = ['C', '±', '%', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', '.', '=']
const SCIENCE_KEYS = [
  ['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['log', 'log10('],
  ['ln', 'ln('], ['√', 'sqrt('], ['π', 'pi'], ['e', 'e'],
  ['x²', '^2'], ['xʸ', '^'], ['(', '('], [')', ')'],
] as const

const panel = ref<HTMLElement | null>(null)
const expression = ref('')
const science = ref(false)
const finished = ref(false)
const error = ref('')
const preview = computed(() => {
  const result = evaluate(expression.value)
  return !finished.value && result.ok ? formatNumber(result.value) : ''
})

onMounted(() => {
  const node = panel.value
  if (node?.closest('[data-window-frame]')?.contains(document.activeElement)) {
    node.focus({ preventScroll: true })
  }
})

function update(value: string, evaluated = false): void {
  if (value.length > 512) return
  expression.value = value
  finished.value = evaluated
  error.value = ''
}

function append(value: string): void {
  const startsValue = /^[0-9.a-z(]/.test(value)
  update((finished.value && startsValue ? '' : expression.value) + value)
}

function equals(): void {
  const result = evaluate(expression.value)
  if (result.ok) update(formatNumber(result.value), true)
  else if (result.error !== 'empty') error.value = props.t('widget.calculator.error.' + result.error)
}

function basicKey(key: string): void {
  if (key === '=') equals()
  else if (key === 'C') update('')
  else if (key === '±') {
    if (expression.value) update(`-(${expression.value})`)
  } else {
    append(({ '÷': '/', '×': '*', '−': '-' } as Record<string, string>)[key] ?? key)
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
  const key = event.key
  if (key === 'Enter' || key === '=') equals()
  else if (key === 'Backspace') update(expression.value.slice(0, -1))
  else if (key === 'Delete' || key.toLowerCase() === 'c') update('')
  else if (/^[0-9.+\-*/%^()]$/.test(key)) append(key)
  else return
  event.preventDefault()
}
</script>

<template>
  <div ref="panel" tabindex="0" class="h-full overflow-y-auto p-4 text-white focus:outline-none" data-calculator-panel @keydown="onKeydown">
    <output class="mb-3 block min-h-16 break-all rounded-xl bg-black/25 p-3 text-right text-xl tabular-nums" aria-live="polite">
      {{ expression || '0' }}
      <span v-if="preview" class="block text-sm text-white/60">= {{ preview }}</span>
      <span v-if="error" class="block text-sm text-red-300">{{ error }}</span>
    </output>
    <div class="mb-2 flex gap-2">
      <button type="button" :aria-pressed="science" class="rounded-lg bg-white/10 px-3 py-2 text-xs" @click="science = !science">{{ t('widget.calculator.scientific') }}</button>
      <button type="button" class="ml-auto rounded-lg bg-white/10 px-3 py-2" :aria-label="t('widget.calculator.backspace')" @click="update(expression.slice(0, -1))">⌫</button>
    </div>
    <div v-if="science" class="mb-2 grid grid-cols-4 gap-2">
      <button v-for="[label, token] in SCIENCE_KEYS" :key="label" type="button" class="rounded-lg bg-indigo-500/20 py-2 text-xs" @click="append(token)">{{ label }}</button>
    </div>
    <div class="grid grid-cols-4 gap-2">
      <button
        v-for="key in BASIC_KEYS"
        :key="key"
        type="button"
        class="rounded-lg bg-white/10 py-2 text-sm"
        :class="{ 'col-span-2': key === '0', 'bg-[#72d565]/30': key === '=' }"
        @click="basicKey(key)"
      >{{ key }}</button>
    </div>
  </div>
</template>
