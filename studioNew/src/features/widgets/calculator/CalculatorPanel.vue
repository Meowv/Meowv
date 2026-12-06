<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { UiIcon } from '@/shared/icons'
import { intlLocale } from '@/i18n'
import { showToast } from '@/shared/composables/useToast'
import ContextMenu from '@/shared/ui/ContextMenu.vue'
import type { MenuEntry } from '@/shared/ui/contextMenu'
import type { WidgetDetailProps } from '../contract'
import { formatNumber } from './calc'
import { BASIC_KEYS, PROGRAMMER_KEYS, scientificKeys } from './calculatorKeys'
import { CALCULATOR_MODES, calculatorWindowSize, type CalculatorWindowState } from './calculatorState'
import type { HistoryEntry } from './history'
import { characterOf, formatInteger } from './programmer'
import { prettyExpression, useCalculator } from './useCalculator'
import './calculator.css'

defineOptions({ inheritAttrs: false })
const props = defineProps<WidgetDetailProps & { detailState: CalculatorWindowState }>()
const view = props.detailState
const calc = useCalculator(view, props.t)
const {
  angle, radix, input, result, error, display, second, programmer, binary, currentBits, history, selectedHistory,
} = calc
const panel = ref<HTMLElement>()
const unicode = ref(false)
const historyMenu = ref<{
  entry: HistoryEntry; x: number; y: number; trigger: HTMLElement; portal: HTMLElement | 'body'
}>()
const showHistory = computed(() => view.historyOpen && !programmer.value)
const science = computed(() => view.mode === 'scientific')
const extraKeys = computed(() => scientificKeys(second.value, angle.value === 'rad'))
const readoutStyle = computed(() => ({
  '--calc-result-size': Math.min(16, 150 / Math.max(1, display.value.length + (programmer.value ? 2 : 0))) + 'cqw',
}))
const activeOperator = computed(() => result.value === null ? input.value.trim().at(-1) : undefined)
const historyActions = computed<MenuEntry[]>(() => [
  { id: 'expression', label: props.t('widget.calculator.copyExpression'), icon: 'copy' },
  { id: 'result', label: props.t('widget.calculator.copyResult'), icon: 'copy' },
  { id: 'delete', label: props.t('widget.calculator.deleteEntry'), icon: 'delete', divider: true, danger: true },
])
const historyGroups = computed(() => {
  const locale = intlLocale(props.language)
  const today = new Date()
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  const formatter = new Intl.DateTimeFormat(locale, { dateStyle: 'medium' })
  const groups = new Map<string, HistoryEntry[]>()
  for (const entry of history.value) {
    const date = new Date(entry.createdAt)
    const label = date.toDateString() === today.toDateString() ? props.t('widget.calculator.today')
      : date.toDateString() === yesterday.toDateString() ? props.t('widget.calculator.yesterday') : formatter.format(date)
    const entries = groups.get(label) ?? []
    if (!groups.has(label)) groups.set(label, entries)
    entries.push(entry)
  }
  return groups
})
const bitRows = computed(() => [0, 32].map(start =>
  Array.from({ length: 8 }, (_, group) => Array.from({ length: 4 }, (_, index) => {
    const offset = start + group * 4 + index
    return { index: 63 - offset, value: binary.value[offset] }
  })),
))

watch(
  () => [view.mode, showHistory.value, programmer.value && view.bitsVisible, props.minimized],
  () => {
    if (props.minimized) return
    const size = calculatorWindowSize(view)
    props.resizeTo?.(size.width, size.height)
  },
  { flush: 'post' },
)

function historyResult(entry: HistoryEntry): string {
  return entry.mode === 'programmer' ? formatInteger(BigInt(entry.result), entry.radix) : formatNumber(Number(entry.result))
}

function openHistoryMenu(entry: HistoryEntry, event: MouseEvent): void {
  const trigger = event.currentTarget as HTMLElement
  historyMenu.value = {
    entry, x: event.clientX, y: event.clientY, trigger,
    portal: trigger.closest<HTMLElement>('[data-window-host]') ?? 'body',
  }
}

function handleHistoryAction(action: string): void {
  const entry = historyMenu.value?.entry
  historyMenu.value = undefined
  if (!entry) return
  if (action === 'delete') {
    deleteHistoryEntry(entry.id)
    return
  }
  const text = action === 'expression' ? entry.expression : historyResult(entry)
  void Promise.resolve().then(() => navigator.clipboard.writeText(text)).catch(() =>
    showToast(props.t('widget.calculator.clipboardError'), { kind: 'warning' }),
  )
}

function deleteHistoryEntry(id: string): void {
  if (!history.value.some(entry => entry.id === id)) return
  if (selectedHistory.value === id) selectedHistory.value = undefined
  calc.save(data => ({ ...data, history: data.history.filter(entry => entry.id !== id) }))
}

function deleteSelectedHistory(): void {
  if (selectedHistory.value) deleteHistoryEntry(selectedHistory.value)
}

view.deleteSelectedHistory = deleteSelectedHistory
watch(() => history.value.some(entry => entry.id === selectedHistory.value), selected => {
  view.canDeleteHistory = selected
}, { immediate: true })

function onKeydown(event: KeyboardEvent): void {
  if (event.defaultPrevented || event.isComposing || event.altKey) return
  const key = event.key
  if (event.ctrlKey || event.metaKey) {
    const mode = /^[123]$/.test(key) ? CALCULATOR_MODES[Number(key) - 1] : undefined
    if (!mode) return
    calc.selectMode(mode)
    panel.value?.focus({ preventScroll: true })
    event.preventDefault()
    return
  }
  if (key === 'Enter' && event.target instanceof HTMLElement && event.target.closest('button')) return
  let action: string
  if (key === 'Enter' || key === '=') action = '='
  else if (key === 'Backspace') action = 'backspace'
  else if (key === 'Delete' || key === 'Escape') action = 'clear'
  else if (/^[0-9+\-*/]$/.test(key)) action = key
  else if (programmer.value && /^[A-F()]$/i.test(key)) action = key.toUpperCase()
  else if (!programmer.value && /^[.%]$/.test(key)) action = key
  else if (science.value && /^[()^]$/.test(key)) action = key
  else return
  if (calc.canEnter(action)) {
    calc.handleKey(action)
    panel.value?.focus({ preventScroll: true })
  }
  event.preventDefault()
  event.stopPropagation()
}

function onCopy(event: ClipboardEvent): void {
  const value = calc.currentValue()
  if (value === null || !event.clipboardData) return
  event.clipboardData.setData('text/plain', typeof value === 'number' ? formatNumber(value) : calc.rawText(value))
  event.preventDefault()
}

function onPaste(event: ClipboardEvent): void {
  if (event.clipboardData && calc.paste(event.clipboardData.getData('text/plain'))) event.preventDefault()
}

let frame: HTMLElement | undefined
onMounted(() => {
  frame = panel.value?.closest<HTMLElement>('[data-window-frame]') ?? panel.value
  frame?.addEventListener('keydown', onKeydown)
  frame?.addEventListener('copy', onCopy)
  frame?.addEventListener('paste', onPaste)
  if (frame?.contains(document.activeElement)) panel.value?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  if (view.deleteSelectedHistory === deleteSelectedHistory) view.deleteSelectedHistory = undefined
  frame?.removeEventListener('keydown', onKeydown)
  frame?.removeEventListener('copy', onCopy)
  frame?.removeEventListener('paste', onPaste)
})
</script>

<template>
  <div
    ref="panel" tabindex="0" class="calculator" :class="'calculator--' + view.mode"
    data-calculator-panel data-ignore-space-lock
  >
    <aside v-if="showHistory" class="calculator-history desktop-scrollbar" :aria-label="t('widget.calculator.history')">
      <p v-if="!history.length" class="calculator-history-empty">{{ t('widget.calculator.emptyHistory') }}</p>
      <section v-for="[label, entries] in historyGroups" :key="label">
        <h3>{{ label }}</h3>
        <button
          v-for="entry in entries" :key="entry.id" type="button" class="calculator-history-entry"
          :aria-pressed="selectedHistory === entry.id" data-calculator-history-entry
          @click="calc.recall(entry)"
          @contextmenu.stop.prevent="openHistoryMenu(entry, $event)"
        >
          <span v-if="entry.mode !== 'basic'" class="calculator-history-mode">{{ t('widget.calculator.mode.' + entry.mode) }}</span>
          <span>{{ prettyExpression(entry.expression) }}</span>
          <strong>{{ historyResult(entry) }}</strong>
        </button>
      </section>
    </aside>
    <div class="calculator-main">
      <div class="calculator-display" aria-live="polite">
        <span v-if="science" class="calculator-angle">{{ angle.toUpperCase() }}</span>
        <div class="calculator-expression" dir="ltr" data-calculator-expression :title="prettyExpression(input)">
          {{ result !== null || error ? prettyExpression(input) : '' }}
        </div>
        <div
          class="calculator-result" :style="readoutStyle" dir="ltr" data-calculator-result
          :title="error ? t('widget.calculator.error.' + error) : display"
        >
          {{ display }}<sub v-if="programmer && !error">{{ radix }}</sub>
        </div>
        <div v-if="error" class="calculator-error">{{ t('widget.calculator.error.' + error) }}</div>
      </div>

      <template v-if="programmer">
        <div class="calculator-toolbar">
          <div class="calculator-segment" role="group" :aria-label="t('widget.calculator.character')">
            <button type="button" :aria-pressed="!unicode" @click="unicode = false">ASCII</button>
            <button type="button" :aria-pressed="unicode" @click="unicode = true">Unicode</button>
          </div>
          <button type="button" class="calculator-toolbar-button" @click="view.bitsVisible = !view.bitsVisible">
            {{ t(view.bitsVisible ? 'widget.calculator.hideBits' : 'widget.calculator.showBits') }}
          </button>
          <div class="calculator-segment" role="group" :aria-label="t('widget.calculator.radix')">
            <button v-for="base in [8, 10, 16] as const" :key="base" type="button" :aria-pressed="base === radix"
              @click="calc.changeRadix(base)">{{ base }}</button>
          </div>
        </div>
        <output class="calculator-character">{{ characterOf(currentBits, unicode) }}</output>
        <div v-if="view.bitsVisible" class="calculator-bits" :aria-label="t('widget.calculator.binary')">
          <div v-for="(row, index) in bitRows" :key="index" class="calculator-bit-row">
            <div v-for="(group, groupIndex) in row" :key="groupIndex" class="calculator-bit-group">
              <button
                v-for="bit in group" :key="bit.index" type="button"
                :aria-pressed="bit.value === '1'" :aria-label="t('widget.calculator.bit', { index: bit.index })"
                :data-calculator-bit="bit.index" @click="calc.flipBit(bit.index)"
              >{{ bit.value }}</button>
            </div>
            <div class="calculator-bit-scale"><span>{{ 63 - index * 32 }}</span><span>{{ 47 - index * 32 }}</span><span>{{ 32 - index * 32 }}</span></div>
          </div>
        </div>
      </template>

      <div class="calculator-keyboards">
        <div v-if="science" class="calculator-keys calculator-keys--science">
          <button
            v-for="key in extraKeys" :key="key.action" type="button" class="calculator-key"
            :data-tone="key.tone" :data-calculator-key="key.action"
            :aria-pressed="key.action === 'second' ? second : undefined"
            @pointerdown.prevent @click="calc.handleKey(key.action)"
          >{{ key.label }}</button>
        </div>
        <div class="calculator-keys" :class="programmer ? 'calculator-keys--programmer' : 'calculator-keys--numeric'">
          <button
            v-for="key in programmer ? PROGRAMMER_KEYS : BASIC_KEYS" :key="key.action" type="button"
            class="calculator-key" :data-tone="key.tone" :data-calculator-key="key.action"
            :aria-label="key.action === 'backspace' ? t('widget.calculator.backspace') : undefined"
            :aria-pressed="key.tone === 'operator' && key.action !== '=' ? activeOperator === key.action : undefined"
            :disabled="!calc.canEnter(key.action)"
            @pointerdown.prevent @click="calc.handleKey(key.action)"
          >
            <UiIcon v-if="key.action === 'backspace'" name="backspace" :size="21" />
            <template v-else>{{ key.label }}</template>
          </button>
        </div>
      </div>
    </div>
    <Teleport v-if="historyMenu" :to="historyMenu.portal">
      <ContextMenu data-ignore-space-lock :x="historyMenu.x" :y="historyMenu.y" :entries="historyActions"
        :return-target="historyMenu.trigger" @close="historyMenu = undefined" @select="handleHistoryAction" />
    </Teleport>
  </div>
</template>
