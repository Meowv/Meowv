import { computed, inject, shallowRef } from 'vue';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import type { ScopedStorage } from '@/core/storage/scopedStorage';
import type { Angle } from './calc';
import { CALCULATOR_MODES, type CalculatorMode } from './calculatorState';
import {
  RADICES,
  WORD_SIZES,
  DEFAULT_INTEGER_FORMAT,
  type Radix,
  type IntegerFormat,
} from './programmer';

const KEY = 'calculator';
const LIMIT = 200;

export interface HistoryEntry {
  id: string;
  mode: CalculatorMode;
  expression: string;
  result: string;
  createdAt: number;
  angle: Angle;
  radix: Radix;
  format?: IntegerFormat;
}

interface CalculatorData {
  mode: CalculatorMode;
  angle: Angle;
  radix: Radix;
  format: IntegerFormat;
  history: HistoryEntry[];
}

function validFormat(format: IntegerFormat | undefined): format is IntegerFormat {
  return (
    !!format &&
    WORD_SIZES.includes(format.width) &&
    (format.signedness === 'signed' || format.signedness === 'unsigned')
  );
}

export function historyFormat(entry: HistoryEntry): IntegerFormat {
  return entry.format ?? { width: 64, signedness: entry.radix === 10 ? 'signed' : 'unsigned' };
}

function validEntry(entry: unknown): entry is HistoryEntry {
  if (!entry || typeof entry !== 'object') return false;
  const value = entry as Partial<HistoryEntry>;
  return (
    typeof value.id === 'string' &&
    CALCULATOR_MODES.some((mode) => mode === value.mode) &&
    typeof value.expression === 'string' &&
    value.expression.length <= 512 &&
    (value.format === undefined || validFormat(value.format)) &&
    typeof value.result === 'string' &&
    (value.mode === 'programmer'
      ? /^\d{1,20}$/.test(value.result) &&
        BigInt(value.result) < 1n << BigInt(value.format?.width ?? 64)
      : value.result !== '' && Number.isFinite(Number(value.result))) &&
    typeof value.createdAt === 'number' &&
    Number.isFinite(new Date(value.createdAt).getTime()) &&
    (value.angle === 'deg' || value.angle === 'rad') &&
    value.radix !== undefined &&
    RADICES.includes(value.radix)
  );
}

function createStorage(storage?: ScopedStorage) {
  const data = shallowRef<CalculatorData>({
    mode: 'basic',
    angle: 'deg',
    radix: 10,
    format: DEFAULT_INTEGER_FORMAT,
    history: [],
  });
  const ready = Promise.resolve(storage?.getJson<Partial<CalculatorData>>(KEY))
    .then((saved) => {
      if (!saved) return;
      data.value = {
        mode: CALCULATOR_MODES.find((mode) => mode === saved.mode) ?? 'basic',
        angle: saved.angle === 'rad' ? 'rad' : 'deg',
        radix: RADICES.find((radix) => radix === saved.radix) ?? 10,
        format: validFormat(saved.format) ? saved.format : DEFAULT_INTEGER_FORMAT,
        history: Array.isArray(saved.history)
          ? saved.history.filter(validEntry).slice(0, LIMIT)
          : [],
      };
    })
    .catch(() => {});
  let writes = Promise.resolve();

  function update(change: (previous: CalculatorData) => CalculatorData): Promise<void> {
    const run = writes.then(async () => {
      await ready;
      const next = change(data.value);
      data.value = next;
      await storage?.setJson(KEY, next);
    });
    writes = run.catch(() => {});
    return run;
  }
  return { data, ready, update };
}

const scopes = new WeakMap<ScopedStorage, ReturnType<typeof createStorage>>();

export function useCalculatorStorage() {
  const boot = inject(BOOT_RESULT_KEY, undefined);
  const temporary = createStorage();
  return computed(() => {
    const storage = boot?.scopeStorage.value;
    if (!storage) return temporary;
    let saved = scopes.get(storage);
    if (!saved) {
      saved = createStorage(storage);
      scopes.set(storage, saved);
    }
    return saved;
  });
}

export function addHistory(data: CalculatorData, entry: HistoryEntry): CalculatorData {
  return { ...data, history: [entry, ...data.history].slice(0, LIMIT) };
}
