import { computed, inject, shallowRef } from 'vue'
import { BOOT_RESULT_KEY } from '@/contracts/boot'
import type { ScopedStorage } from '@/core/storage/scopedStorage'
import type { Angle } from './calc'
import { CALCULATOR_MODES, type CalculatorMode } from './calculatorState'
import type { Radix } from './programmer'

const KEY = 'calculator'
const LIMIT = 200

export interface HistoryEntry {
  id: string
  mode: CalculatorMode
  expression: string
  result: string
  createdAt: number
  angle: Angle
  radix: Radix
}

interface CalculatorData {
  mode: CalculatorMode
  angle: Angle
  radix: Radix
  history: HistoryEntry[]
}

function validEntry(entry: unknown): entry is HistoryEntry {
  if (!entry || typeof entry !== 'object') return false
  const value = entry as Partial<HistoryEntry>
  return typeof value.id === 'string' && CALCULATOR_MODES.some(mode => mode === value.mode) &&
    typeof value.expression === 'string' && value.expression.length <= 512 &&
    typeof value.result === 'string' && (value.mode === 'programmer'
      ? /^\d{1,20}$/.test(value.result) : value.result !== '' && Number.isFinite(Number(value.result))) &&
    typeof value.createdAt === 'number' && Number.isFinite(new Date(value.createdAt).getTime()) &&
    (value.angle === 'deg' || value.angle === 'rad') && (value.radix === 8 || value.radix === 10 || value.radix === 16)
}

function createStorage(storage?: ScopedStorage) {
  const data = shallowRef<CalculatorData>({ mode: 'basic', angle: 'deg', radix: 10, history: [] })
  const ready = Promise.resolve(storage?.getJson<Partial<CalculatorData>>(KEY)).then((saved) => {
    if (!saved) return
    data.value = {
      mode: CALCULATOR_MODES.find(mode => mode === saved.mode) ?? 'basic',
      angle: saved.angle === 'rad' ? 'rad' : 'deg',
      radix: saved.radix === 8 || saved.radix === 16 ? saved.radix : 10,
      history: Array.isArray(saved.history) ? saved.history.filter(validEntry).slice(0, LIMIT) : [],
    }
  }).catch(() => {})
  let writes = Promise.resolve()

  function update(change: (previous: CalculatorData) => CalculatorData): Promise<void> {
    const run = writes.then(async () => {
      await ready
      const next = change(data.value)
      data.value = next
      await storage?.setJson(KEY, next)
    })
    writes = run.catch(() => {})
    return run
  }
  return { data, ready, update }
}

const scopes = new WeakMap<ScopedStorage, ReturnType<typeof createStorage>>()

export function useCalculatorStorage() {
  const boot = inject(BOOT_RESULT_KEY, undefined)
  const temporary = createStorage()
  return computed(() => {
    const storage = boot?.scopeStorage.value
    if (!storage) return temporary
    let saved = scopes.get(storage)
    if (!saved) {
      saved = createStorage(storage)
      scopes.set(storage, saved)
    }
    return saved
  })
}

export function addHistory(data: CalculatorData, entry: HistoryEntry): CalculatorData {
  return { ...data, history: [entry, ...data.history].slice(0, LIMIT) }
}
