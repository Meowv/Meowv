import { computed, ref, shallowRef, watch } from 'vue'
import type { Translate } from '@/i18n'
import { showToast } from '@/shared/composables/useToast'
import { evaluate, formatNumber, normalizeExpression, repeatCalculation, type Angle, type CalcError } from './calc'
import { addHistory, useCalculatorStorage, type HistoryEntry } from './history'
import type { CalculatorMode, CalculatorWindowState } from './calculatorState'
import {
  binary64, convertProgramExpression, evaluateProgrammer, formatInteger, normalize64, signed64, validDigits, type Radix,
} from './programmer'

const PROGRAM_OPERATORS = new Set(['AND', 'OR', 'NOR', 'XOR', 'MOD', '<<', '>>'])
const MATH_OPERATORS = new Set(['+', '-', '*', '/', '^', 'root', 'logbase', 'revpow'])
const MAX_INPUT = 512

export function prettyExpression(expression: string): string {
  return expression.replace(/\*/g, '×').replace(/\//g, '÷').replace(/-/g, '−')
    .replace(/\bpi\b/g, 'π').replace(/\broot\b/g, '√').replace(/\blogbase\b/g, 'logᵧ')
    .replace(/\b(ROL|ROR|MOD|FLIP8|FLIP16|SHL1|SHR1)\b/g, word =>
      ({ ROL: 'RoL', ROR: 'RoR', MOD: 'mod', FLIP8: 'flip₈', FLIP16: 'flip₁₆', SHL1: '«', SHR1: '»' })[word]!)
}

/** 返回末尾完整操作数的起点，便于只对当前数字或括号应用函数。 */
function lastOperand(expression: string, programmer: boolean): number | undefined {
  const base = expression.trimEnd().replace(/[%!]+$/, '')
  if (base.endsWith(')')) {
    let depth = 0
    for (let index = base.length - 1; index >= 0; index--) {
      if (base[index] === ')') depth++
      if (base[index] === '(' && --depth === 0) {
        const word = /[a-z][a-z0-9]*\s*$/i.exec(base.slice(0, index))
        const name = word?.[0].trim()
        return word && name && !PROGRAM_OPERATORS.has(name) && !MATH_OPERATORS.has(name) ? word.index : index
      }
    }
    return undefined
  }
  const tokens = programmer ? /[A-Z0-9]+|[^\s]/gi : /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z][a-z0-9]*|[^\s]/gi
  const token = [...base.matchAll(tokens)].at(-1)
  if (!token || token.index + token[0].length !== base.length) return undefined
  return (programmer ? /^[0-9A-F]+$/i : /^(?:\d|\.\d|e$|pi$)/i).test(token[0]) ? token.index : undefined
}

function closeGroups(expression: string): string {
  let depth = 0
  for (const character of expression) {
    if (character === '(') depth++
    else if (character === ')') depth--
  }
  return depth > 0 ? expression + ')'.repeat(depth) : expression
}

export function useCalculator(view: CalculatorWindowState, t: Translate) {
  const storage = useCalculatorStorage()
  const input = ref('')
  const inputReadout = ref<string>()
  const result = shallowRef<number | bigint | null>(null)
  const repeat = shallowRef<Extract<ReturnType<typeof evaluate>, { ok: true }>['repeat']>()
  const error = ref<CalcError>()
  const angle = ref<Angle>('deg')
  const radix = ref<Radix>(10)
  const memory = ref(0)
  const second = ref(false)
  const selectedHistory = ref<string>()
  const programmer = computed(() => view.mode === 'programmer')
  const history = computed(() => storage.value.data.value.history)

  function save(change: Parameters<(typeof storage.value)['update']>[0]): void {
    void storage.value.update(change).catch(() => showToast(t('widget.calculator.storageError'), { kind: 'warning' }))
  }

  function changeInput(value: string): void {
    if (value.length > MAX_INPUT) return
    input.value = value
    inputReadout.value = undefined
    result.value = null
    repeat.value = undefined
    error.value = undefined
    selectedHistory.value = undefined
  }

  function rawText(value: number | bigint): string {
    return typeof value === 'bigint' ? formatInteger(value, radix.value) : String(value)
  }

  function activeInput(): string {
    return result.value === null ? input.value.trimEnd() : rawText(result.value)
  }

  function currentValue(): number | bigint | null {
    if (result.value !== null) return result.value
    const evaluated = programmer.value
      ? evaluateProgrammer(closeGroups(input.value), radix.value)
      : evaluate(closeGroups(input.value), angle.value)
    return evaluated.ok ? evaluated.value : null
  }

  const currentBits = computed(() => {
    const value = currentValue()
    return typeof value === 'bigint' ? value : 0n
  })
  const display = computed(() => {
    if (error.value) return t('widget.calculator.error')
    if (result.value === null) return inputReadout.value ?? (prettyExpression(input.value) || '0')
    return typeof result.value === 'bigint' ? rawText(result.value) : formatNumber(result.value)
  })

  function publish(expression: string, value: number | bigint): void {
    input.value = expression
    result.value = value
    error.value = undefined
    const entry: HistoryEntry = {
      id: globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + '-' + Math.random(),
      mode: view.mode, expression, result: String(value), createdAt: Date.now(), angle: angle.value, radix: radix.value,
    }
    selectedHistory.value = entry.id
    save(data => addHistory(data, entry))
  }

  function equals(): void {
    if (result.value !== null) {
      if (typeof result.value === 'number' && repeat.value) {
        const previous = result.value
        const next = repeatCalculation(previous, repeat.value)
        if (next.ok) publish(String(previous) + ' ' + repeat.value.operator + ' ' + repeat.value.operand, next.value)
        else error.value = next.error
      }
      return
    }
    const expression = closeGroups(input.value.trim())
    const value = programmer.value ? evaluateProgrammer(expression, radix.value) : evaluate(expression, angle.value)
    if (value.ok) {
      repeat.value = 'repeat' in value ? value.repeat : undefined
      publish(expression, value.value)
    } else if (value.error !== 'empty') error.value = value.error
  }

  function append(value: string): void {
    const operator = MATH_OPERATORS.has(value) || PROGRAM_OPERATORS.has(value)
    const postfix = value === '%' || value === '!'
    const source = (error.value || result.value !== null) && !(operator || postfix)
      ? '' : result.value === null ? input.value : activeInput()
    const separated = value.length > 1 && operator ? ' ' + value + ' ' : value
    if (value === '.' && /(?:^|[^\w.])\d*\.\d*$/.test(source)) return
    changeInput(source + separated)
  }

  function transform(wrap: (value: string) => string, prefix?: string): void {
    const source = activeInput()
    const start = lastOperand(source, programmer.value)
    if (start === undefined) {
      if (prefix !== undefined) changeInput(source + prefix)
      return
    }
    changeInput(source.slice(0, start) + wrap(source.slice(start)))
  }

  function toggleSign(): void {
    const source = result.value === null ? input.value : activeInput()
    const start = lastOperand(source, false) ?? source.length
    const prefix = source.slice(0, start)
    const sign = prefix.trimEnd().length - 1
    const left = prefix.slice(0, sign).trimEnd()
    if (prefix[sign] === '-' && (!left || /(?:[+\-*/^(]|\b(?:root|logbase|revpow))$/.test(left))) {
      const separator = /\b(?:root|logbase|revpow)-[\da-z]/i.test(source.slice(0, sign + 2)) ? ' ' : ''
      changeInput(source.slice(0, sign) + separator + source.slice(sign + 1))
    } else {
      changeInput(prefix + '-' + source.slice(start))
    }
  }

  function enterValue(value: number): void {
    const literal = String(value)
    if (result.value !== null || error.value) changeInput(literal)
    else transform(() => literal, literal)
    if (input.value === literal) inputReadout.value = formatNumber(value)
  }

  function changeRadix(next: Radix, persist = true): void {
    if (next === radix.value) return
    if (programmer.value && result.value === null) {
      try {
        const value = /^[+-]?\s*[0-9a-f]+$/i.test(input.value.trim())
          ? evaluateProgrammer(input.value, radix.value) : null
        changeInput(value?.ok ? formatInteger(value.value, next) : convertProgramExpression(input.value, radix.value, next))
      } catch { changeInput('') }
    } else if (programmer.value && typeof result.value === 'bigint') {
      // 结果只换显示进制，历史条目保留计算时使用的进制。
      input.value = formatInteger(result.value, next)
    }
    radix.value = next
    if (persist) save(data => ({ ...data, radix: next }))
  }

  function captureDraft() {
    return {
      input: input.value, readout: inputReadout.value, result: result.value,
      repeat: repeat.value, error: error.value, historyId: selectedHistory.value,
    }
  }
  let mathDraft = captureDraft()
  let programmerDraft = captureDraft()
  let programmerDraftRadix = radix.value
  let restoringMode = false
  let modeRevision = 0

  function restoreDraft(draft: ReturnType<typeof captureDraft>): void {
    input.value = draft.input
    inputReadout.value = draft.readout
    result.value = draft.result
    repeat.value = draft.repeat
    error.value = draft.error
    selectedHistory.value = draft.historyId
  }

  function restoreMode(mode: CalculatorMode): void {
    restoringMode = true
    view.mode = mode
    restoringMode = false
  }

  watch(() => view.mode, (next, previous) => {
    if (!restoringMode) {
      modeRevision++
      save(data => ({ ...data, mode: next }))
    }
    if (next !== 'programmer' && previous !== 'programmer') return
    const draft = captureDraft()
    if (next === 'programmer') {
      mathDraft = draft
      const entered = draft.error ? null : evaluate(closeGroups(draft.input), angle.value)
      const value = draft.result ?? (entered?.ok ? entered.value : null)
      if (typeof value === 'number' && Number.isSafeInteger(value)) {
        const integer = normalize64(BigInt(value))
        changeInput(formatInteger(integer, radix.value))
        result.value = integer
      } else {
        restoreDraft(programmerDraft)
        if (programmerDraftRadix !== radix.value) {
          const preferred = radix.value
          radix.value = programmerDraftRadix
          changeRadix(preferred, false)
        }
      }
    } else {
      programmerDraft = draft
      programmerDraftRadix = radix.value
      restoreDraft(mathDraft)
      const entered = draft.error ? null : evaluateProgrammer(closeGroups(draft.input), radix.value)
      const value = draft.result ?? (entered?.ok ? entered.value : null)
      if (typeof value !== 'bigint') return
      const number = Number(signed64(value))
      if (!Number.isSafeInteger(number)) return
      changeInput(String(number))
      result.value = number
    }
  }, { flush: 'sync' })

  watch(() => storage.value.data.value.angle, value => { angle.value = value }, { immediate: true })
  watch(() => storage.value.data.value.radix, value => changeRadix(value, false), { immediate: true })
  watch(storage, (scope, previous, onCleanup) => {
    let active = true
    onCleanup(() => { active = false })
    if (previous) {
      restoreMode('basic')
      changeInput('')
      mathDraft = captureDraft()
      programmerDraft = captureDraft()
      programmerDraftRadix = radix.value
      memory.value = 0
      second.value = false
      view.historyOpen = false
    }
    const revision = modeRevision
    void scope.ready.then(() => {
      if (active && revision === modeRevision) restoreMode(scope.data.value.mode)
    })
  }, { immediate: true })

  function selectMode(mode: CalculatorMode): void {
    view.mode = mode
  }

  function recall(entry: HistoryEntry): void {
    selectMode(entry.mode)
    angle.value = entry.angle
    radix.value = entry.radix
    input.value = entry.expression
    result.value = entry.mode === 'programmer' ? BigInt(entry.result) : Number(entry.result)
    const value = entry.mode === 'programmer' ? null : evaluate(entry.expression, entry.angle)
    repeat.value = value?.ok ? value.repeat : undefined
    error.value = undefined
    selectedHistory.value = entry.id
  }

  function flipBit(bit: number): void {
    const value = currentBits.value ^ (1n << BigInt(bit))
    changeInput(formatInteger(value, radix.value))
  }

  function handleKey(action: string): void {
    if (action.startsWith('wrap:')) {
      const name = action.slice(5)
      transform(value => name + '(' + value + ')', name + '(')
      return
    }
    if (action.startsWith('int:')) {
      transform(value => action.slice(4) + '(' + value + ')', action.slice(4) + '(')
      return
    }
    switch (action) {
      case '=': equals(); return
      case 'clear': changeInput(''); return
      case 'backspace': {
        const source = activeInput()
        const token = /(?:\s+(?:AND|OR|XOR|NOR|MOD|root|logbase|revpow)|[<>]{2}|[a-z][a-z0-9]*\()$/i.exec(source)
        changeInput(source.slice(0, token?.index ?? -1))
        return
      }
      case 'negate': toggleSign(); return
      case 'square': transform(value => '(' + value + ')^2'); return
      case 'cube': transform(value => '(' + value + ')^3'); return
      case 'reversePower': append('revpow'); return
      case 'angle': {
        const next = angle.value === 'deg' ? 'rad' : 'deg'
        angle.value = next
        save(data => ({ ...data, angle: next }))
        return
      }
      case 'second': second.value = !second.value; return
      case 'mc': memory.value = 0; return
      case 'mr': enterValue(memory.value); return
      case 'm+':
      case 'm-': {
        const value = currentValue()
        if (typeof value === 'number') {
          const next = memory.value + (action === 'm+' ? value : -value)
          if (Number.isFinite(next)) memory.value = next
          else error.value = 'not_finite'
        }
        return
      }
      case 'random': enterValue(Math.random()); return
      case 'pi':
      case 'e':
        if (result.value !== null || error.value) changeInput(action)
        else append((lastOperand(input.value, false) === undefined ? '' : '*') + action)
        return
      case 'exponent': if (/\d$/.test(activeInput())) changeInput(activeInput() + 'e'); return
      case '%':
      case '!': if (lastOperand(activeInput(), false) !== undefined) append(action); return
      default: append(action)
    }
  }

  function paste(text: string): boolean {
    const value = normalizeExpression(text)
    const evaluated = programmer.value ? evaluateProgrammer(value, radix.value) : evaluate(value, angle.value)
    if (!evaluated.ok && evaluated.error !== 'division_by_zero' && evaluated.error !== 'not_finite') return false
    changeInput(value)
    return true
  }

  function canEnter(action: string): boolean {
    return !programmer.value || !/^[A-F\d]+$/i.test(action) || validDigits(action, radix.value)
  }

  return {
    input, result, angle, radix, memory, second, history, selectedHistory, programmer, display, error,
    currentBits, changeRadix, selectMode, recall, flipBit, handleKey, paste, canEnter, currentValue, rawText, save,
    binary: computed(() => binary64(currentBits.value)),
  }
}
