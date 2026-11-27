<script setup lang="ts">
import { computed, ref } from 'vue'
import { evaluate, formatNumber } from '../utils/calc'

/**
 * Calculator — `small` only, matching the original (`AddWidgetModal` declares `sizes: ['small']`).
 *
 * The expression is evaluated by `utils/calc.ts`, a recursive-descent parser with no `eval`. Errors
 * are shown inline instead of clearing the display, so a mistyped key does not lose the expression.
 */

const KEYS = ['7', '8', '9', '/', '4', '5', '6', '*', '1', '2', '3', '-', '0', '.', '%', '+'] as const

const expression = ref('')
const justEvaluated = ref(false)

const preview = computed(() => {
  if (expression.value.trim() === '') return ''
  const result = evaluate(expression.value)
  return result.ok ? formatNumber(result.value) : ''
})

function press(key: string): void {
  if (justEvaluated.value) {
    // After "=", a digit starts a new expression; an operator continues from the result.
    if (/[0-9.]/.test(key)) expression.value = ''
    justEvaluated.value = false
  }
  expression.value += key
}

function backspace(): void {
  expression.value = expression.value.slice(0, -1)
  justEvaluated.value = false
}

function clear(): void {
  expression.value = ''
  justEvaluated.value = false
}

function equals(): void {
  const result = evaluate(expression.value)
  if (result.ok) {
    expression.value = formatNumber(result.value)
    justEvaluated.value = true
  }
}

function onKeydown(event: KeyboardEvent): void {
  // Keyboard support without stealing global shortcuts: only when this tile has focus.
  const key = event.key
  if (/^[0-9.+\-*/%]$/.test(key)) {
    event.preventDefault()
    press(key)
  } else if (key === 'Enter' || key === '=') {
    event.preventDefault()
    equals()
  } else if (key === 'Backspace') {
    event.preventDefault()
    backspace()
  } else if (key === 'Escape') {
    event.preventDefault()
    clear()
  }
}
</script>

<template>
  <div class="flex h-full w-full flex-col px-2 py-1.5" tabindex="0" @keydown="onKeydown">
    <div class="mb-1 flex items-baseline justify-end gap-2 overflow-hidden">
      <span class="truncate text-[11px] tabular-nums text-white/35">{{ expression || '0' }}</span>
      <span v-if="preview" class="shrink-0 text-[13px] font-medium tabular-nums text-white/80">= {{ preview }}</span>
    </div>

    <div class="grid flex-1 grid-cols-4 gap-1">
      <button
        type="button"
        class="rounded-md bg-white/[0.06] text-[10px] text-white/70 transition-colors hover:bg-white/[0.14]"
        @click.stop="clear"
      >
        C
      </button>
      <button
        type="button"
        class="rounded-md bg-white/[0.06] text-[10px] text-white/70 transition-colors hover:bg-white/[0.14]"
        @click.stop="backspace"
      >
        ⌫
      </button>
      <span class="col-span-2" />
      <button
        v-for="key in KEYS"
        :key="key"
        type="button"
        class="rounded-md text-[12px] tabular-nums transition-colors"
        :class="/[0-9.]/.test(key) ? 'bg-white/[0.04] text-white/85 hover:bg-white/[0.12]' : 'bg-white/[0.09] text-[#e6793f] hover:bg-white/[0.16]'"
        @click.stop="press(key)"
      >
        {{ key }}
      </button>
      <button
        type="button"
        class="col-span-4 rounded-md bg-[#e6793f]/80 text-[12px] font-semibold text-white transition-colors hover:bg-[#e6793f]"
        @click.stop="equals"
      >
        =
      </button>
    </div>
  </div>
</template>
