<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue'
import { dismissToastKey, showToast } from '@/shared/composables/useToast'
import { evaluate, formatNumber } from './calc'
import { UiIcon } from '@/shared/icons'

defineOptions({ inheritAttrs: false })

import type { WidgetDetailProps } from '../contract'

const props = defineProps<WidgetDetailProps>()

type KeyType = 'number' | 'operator' | 'function' | 'action' | 'equal'

interface CalcKey {
  label: string
  value: string
  type: KeyType
  span?: number
}

const BASIC_KEYS: CalcKey[] = [
  { label: 'C', value: 'clear', type: 'action' },
  { label: '±', value: 'negate', type: 'action' },
  { label: '%', value: '%', type: 'operator' },
  { label: '÷', value: '/', type: 'operator' },
  { label: '7', value: '7', type: 'number' },
  { label: '8', value: '8', type: 'number' },
  { label: '9', value: '9', type: 'number' },
  { label: '×', value: '*', type: 'operator' },
  { label: '4', value: '4', type: 'number' },
  { label: '5', value: '5', type: 'number' },
  { label: '6', value: '6', type: 'number' },
  { label: '−', value: '-', type: 'operator' },
  { label: '1', value: '1', type: 'number' },
  { label: '2', value: '2', type: 'number' },
  { label: '3', value: '3', type: 'number' },
  { label: '+', value: '+', type: 'operator' },
  { label: '0', value: '0', type: 'number', span: 2 },
  { label: '.', value: '.', type: 'number' },
  { label: '=', value: '=', type: 'equal' },
]

const SCIENCE_KEYS: CalcKey[] = [
  { label: 'sin', value: 'sin(', type: 'function' },
  { label: 'cos', value: 'cos(', type: 'function' },
  { label: 'tan', value: 'tan(', type: 'function' },
  { label: 'log', value: 'log10(', type: 'function' },
  { label: 'ln', value: 'ln(', type: 'function' },
  { label: '√', value: 'sqrt(', type: 'function' },
  { label: 'π', value: 'pi', type: 'number' },
  { label: 'e', value: 'e', type: 'number' },
  { label: 'x²', value: '^2', type: 'operator' },
  { label: '(', value: '(', type: 'operator' },
  { label: ')', value: ')', type: 'operator' },
  { label: 'xʸ', value: '^', type: 'operator' },
]

/** 按键按角色着色，与参考实现 `getButtonStyle` 一致。 */
const KEY_CLASS: Record<KeyType, string> = {
  action: 'bg-[var(--studio-control)] text-[var(--text-secondary)] hover:bg-[var(--studio-control)] active:bg-[var(--studio-hover)]',
  operator: 'bg-[var(--studio-tile)] text-[var(--studio-warning)] hover:bg-[var(--studio-selected)] active:bg-[var(--studio-focus)]',
  equal: 'bg-[var(--studio-accent)] text-[var(--studio-accent-ink)] hover:brightness-95 active:scale-95 font-bold',
  function: 'bg-[var(--studio-tile)] text-[var(--studio-info)] hover:bg-[var(--studio-selected)] active:bg-[var(--studio-focus)]',
  number: 'bg-[var(--studio-tile)] text-[var(--text)] hover:bg-[var(--studio-control)] active:bg-[var(--studio-tile)]',
}

const panel = ref<HTMLElement | null>(null)
const expression = ref('')
const science = ref(false)
const finished = ref(false)
const hasError = ref(false)
const errorToastKey = `calculator-error:${useId()}`
const preview = computed(() => {
  const result = evaluate(expression.value)
  return !finished.value && result.ok ? formatNumber(result.value) : ''
})
const pretty = computed(() => expression.value.replace(/\*/g, '×').replace(/\//g, '÷'))
const display = computed(() => (hasError.value ? props.t('widget.calculator.error') : preview.value || pretty.value || '0'))

onMounted(() => {
  const node = panel.value
  if (node?.closest('[data-window-frame]')?.contains(document.activeElement)) {
    node.focus({ preventScroll: true })
  }
})
onBeforeUnmount(() => dismissToastKey(errorToastKey))

function update(value: string, evaluated = false): void {
  if (value.length > 512) return
  expression.value = value
  finished.value = evaluated
  hasError.value = false
  dismissToastKey(errorToastKey)
}

function append(value: string): void {
  const startsValue = /^[0-9.a-z(]/.test(value)
  update((finished.value && startsValue ? '' : expression.value) + value)
}

function equals(): void {
  const result = evaluate(expression.value)
  if (result.ok) update(formatNumber(result.value), true)
  else if (result.error !== 'empty') {
    hasError.value = true
    showToast(props.t('widget.calculator.error.' + result.error), { kind: 'error', key: errorToastKey })
  }
}

function basicKey(key: CalcKey): void {
  if (key.value === '=') equals()
  else if (key.value === 'clear') update('')
  else if (key.value === 'negate') {
    if (expression.value) update(`-(${expression.value})`)
  } else {
    append(key.value)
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
  <div
    ref="panel"
    tabindex="0"
    class="desktop-scrollbar flex h-full flex-col gap-3 overflow-y-auto p-4 text-[var(--text)] focus:outline-none"
    data-calculator-panel
    @keydown="onKeydown"
  >
    <!-- 显示区：上方算式，下方大号读数 -->
    <div class="rounded-xl border border-transparent bg-[var(--studio-input-bg)] px-4 py-3" aria-live="polite">
      <div class="mb-1 min-h-4 truncate text-right text-[11px] leading-tight text-[var(--text-subtle)]">
        {{ pretty || '\u00a0' }}
      </div>
      <div class="truncate text-right text-[28px] font-light leading-none tabular-nums text-[var(--text)]">
        {{ display }}
      </div>
    </div>

    <!-- 科学计算切换 + 退格 -->
    <div class="flex items-center justify-between">
      <button
        type="button"
        :aria-pressed="science"
        class="rounded-full px-3 py-1 text-[11px] transition-colors"
        :class="science ? 'bg-[var(--studio-selected)] text-[var(--studio-accent)]' : 'bg-[var(--studio-tile)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'"
        @click="science = !science"
      >{{ t('widget.calculator.scientific') }}</button>
      <button
        type="button"
        class="flex items-center justify-center rounded-full bg-[var(--studio-tile)] px-3 py-1 text-[11px] text-[var(--text-muted)] transition-colors hover:text-[var(--text-secondary)]"
        :aria-label="t('widget.calculator.backspace')"
        @click="update(expression.slice(0, -1))"
      >
        <UiIcon name="backspace" :size="14" :stroke="2" />
      </button>
    </div>

    <!-- 科学计算行 -->
    <div v-if="science" class="grid grid-cols-6 gap-1.5">
      <button
        v-for="key in SCIENCE_KEYS"
        :key="key.label"
        type="button"
        class="flex items-center justify-center rounded-lg py-2 text-[11px] font-medium transition-colors"
        :class="KEY_CLASS[key.type]"
        @click="append(key.value)"
      >{{ key.label }}</button>
    </div>

    <!-- 主键盘区 -->
    <div class="grid grid-cols-4 gap-1.5">
      <button
        v-for="key in BASIC_KEYS"
        :key="key.label"
        type="button"
        class="flex items-center justify-center rounded-xl py-3 text-[16px] font-medium transition-colors"
        :class="[KEY_CLASS[key.type], key.span === 2 ? 'col-span-2' : '']"
        @click="basicKey(key)"
      >{{ key.label }}</button>
    </div>
  </div>
</template>
