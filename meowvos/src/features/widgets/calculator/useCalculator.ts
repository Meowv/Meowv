import { computed, ref, shallowRef, watch } from 'vue';
import type { Translate } from '@/i18n';
import { showToast } from '@/shared/composables/useToast';
import { evaluate, formatNumber, repeatCalculation, type Angle, type CalcError } from './calc';
import { addHistory, historyFormat, useCalculatorStorage, type HistoryEntry } from './history';
import type { CalculatorMode, CalculatorWindowState } from './calculatorState';
import {
  binaryWord,
  convertProgramExpression,
  DEFAULT_INTEGER_FORMAT,
  evaluateProgrammer,
  formatInteger,
  integerValue,
  normalizeWord,
  validDigits,
  type IntegerFormat,
  type Radix,
} from './programmer';

import {
  lexExpression,
  MAX_EXPRESSION_LENGTH,
  MATH_OPERATORS,
  normalizeExpression,
  PROGRAM_OPERATORS,
} from './expressionTokens';
import {
  appendExponent,
  appendExpression,
  backspaceExpression,
  closeGroups,
  lastOperand,
  toggleExpressionSign,
} from './expressionEditor';

export function prettyExpression(expression: string): string {
  return expression
    .replace(/\*/g, '×')
    .replace(/\//g, '÷')
    .replace(/-/g, '−')
    .replace(/\bpi\b/g, 'π')
    .replace(/\broot\b/g, '√')
    .replace(/\blogbase\b/g, 'logᵧ')
    .replace(
      /\b(ROL|ROR|MOD|FLIP8|FLIP16|SHL1|SHR1)\b/g,
      (word) =>
        ({
          ROL: 'RoL',
          ROR: 'RoR',
          MOD: 'mod',
          FLIP8: 'flip₈',
          FLIP16: 'flip₁₆',
          SHL1: '«',
          SHR1: '»',
        })[word]!,
    );
}

export function useCalculator(view: CalculatorWindowState, t: Translate) {
  const storage = useCalculatorStorage();
  const input = ref('');
  const inputReadout = ref<string>();
  const result = shallowRef<number | bigint | null>(null);
  const repeat = shallowRef<Extract<ReturnType<typeof evaluate>, { ok: true }>['repeat']>();
  const error = ref<CalcError>();
  const angle = ref<Angle>('deg');
  const radix = ref<Radix>(10);
  const format = shallowRef<IntegerFormat>(DEFAULT_INTEGER_FORMAT);
  const memory = ref(0);
  const second = ref(false);
  const selectedHistory = ref<string>();
  const programmer = computed(() => view.mode === 'programmer');
  const history = computed(() => storage.value.data.value.history);

  function save(change: Parameters<(typeof storage.value)['update']>[0]): void {
    void storage.value
      .update(change)
      .catch(() => showToast(t('widget.calculator.storageError'), { kind: 'warning' }));
  }

  function changeInput(value: string): void {
    if (value.length > MAX_EXPRESSION_LENGTH) return;
    input.value = value;
    inputReadout.value = undefined;
    result.value = null;
    repeat.value = undefined;
    error.value = undefined;
    selectedHistory.value = undefined;
  }

  function rawText(value: number | bigint): string {
    return typeof value === 'bigint'
      ? formatInteger(value, radix.value, format.value)
      : String(value);
  }

  function activeInput(): string {
    return result.value === null ? input.value.trimEnd() : rawText(result.value);
  }

  function currentValue(): number | bigint | null {
    if (result.value !== null) return result.value;
    const evaluated = programmer.value
      ? evaluateProgrammer(closeGroups(input.value), radix.value, format.value)
      : evaluate(closeGroups(input.value), angle.value);
    return evaluated.ok ? evaluated.value : null;
  }

  const currentBits = computed(() => {
    if (!input.value.trim() && result.value === null) return 0n;
    const evaluated =
      typeof result.value === 'bigint'
        ? null
        : evaluateProgrammer(input.value, radix.value, format.value);
    return typeof result.value === 'bigint' ? result.value : evaluated?.ok ? evaluated.value : null;
  });
  const preview = computed(() => {
    if (result.value !== null || error.value || view.mode !== 'scientific') return '';
    const evaluated = evaluate(input.value, angle.value);
    return evaluated.ok ? formatNumber(evaluated.value) : '';
  });
  const canClearEntry = computed(
    () =>
      !programmer.value &&
      result.value === null &&
      !error.value &&
      lastOperand(input.value, false) !== undefined,
  );
  const display = computed(() => {
    if (error.value) return t('widget.calculator.error');
    if (result.value === null) return inputReadout.value ?? (prettyExpression(input.value) || '0');
    return typeof result.value === 'bigint' ? rawText(result.value) : formatNumber(result.value);
  });

  function publish(expression: string, value: number | bigint): void {
    input.value = expression;
    result.value = value;
    error.value = undefined;
    const entry: HistoryEntry = {
      id: globalThis.crypto?.randomUUID?.() ?? String(Date.now()) + '-' + Math.random(),
      mode: view.mode,
      expression,
      result: String(value),
      createdAt: Date.now(),
      angle: angle.value,
      radix: radix.value,
      ...(programmer.value ? { format: format.value } : {}),
    };
    selectedHistory.value = entry.id;
    save((data) => addHistory(data, entry));
  }

  function equals(): void {
    if (result.value !== null) {
      if (typeof result.value === 'number' && repeat.value) {
        const previous = result.value;
        const next = repeatCalculation(previous, repeat.value);
        if (next.ok)
          publish(
            String(previous) + ' ' + repeat.value.operator + ' ' + repeat.value.operand,
            next.value,
          );
        else error.value = next.error;
      }
      return;
    }
    const expression = closeGroups(input.value.trim());
    const value = programmer.value
      ? evaluateProgrammer(expression, radix.value, format.value)
      : evaluate(expression, angle.value);
    if (value.ok) {
      repeat.value = 'repeat' in value ? value.repeat : undefined;
      publish(expression, value.value);
    } else if (value.error !== 'empty') error.value = value.error;
  }

  function append(value: string): void {
    const operator = MATH_OPERATORS.has(value) || PROGRAM_OPERATORS.has(value);
    const postfix = value === '%' || value === '!';
    const source =
      (error.value || result.value !== null) && !(operator || postfix)
        ? ''
        : result.value === null
          ? input.value
          : activeInput();
    const next = appendExpression(source, value, programmer.value);
    if (next !== source) changeInput(next);
  }

  function transform(wrap: (value: string) => string, prefix?: string): void {
    const source = activeInput();
    const start = lastOperand(source, programmer.value);
    if (start === undefined) {
      const last = lexExpression(source, programmer.value).at(-1);
      if (prefix !== undefined && last?.kind !== 'number') changeInput(source + prefix);
      return;
    }
    changeInput(source.slice(0, start) + wrap(source.slice(start)));
  }

  function enterValue(value: number): void {
    const literal = String(value);
    if (result.value !== null || error.value) changeInput(literal);
    else transform(() => literal, literal);
    if (input.value === literal) inputReadout.value = formatNumber(value);
  }

  function changeRadix(next: Radix, persist = true): void {
    if (next === radix.value) return;
    if (programmer.value && result.value === null && input.value) {
      try {
        const tokens = lexExpression(input.value, true);
        const isLiteral =
          tokens.length === 1 || (tokens.length === 2 && ['+', '-'].includes(tokens[0]!.text));
        const value = isLiteral ? evaluateProgrammer(input.value, radix.value, format.value) : null;
        const converted = value?.ok
          ? formatInteger(value.value, next, format.value)
          : convertProgramExpression(input.value, radix.value, next, format.value.width);
        if (converted.length > MAX_EXPRESSION_LENGTH) throw new RangeError();
        changeInput(converted);
      } catch {
        showToast(t('widget.calculator.radixInvalid'), { kind: 'warning' });
        return;
      }
    } else if (programmer.value && typeof result.value === 'bigint') {
      input.value = formatInteger(result.value, next, format.value);
    }
    radix.value = next;
    if (persist) save((data) => ({ ...data, radix: next }));
  }

  function changeFormat(next: IntegerFormat, persist = true): void {
    if (next.width === format.value.width && next.signedness === format.value.signedness) return;
    if (programmer.value && typeof result.value === 'bigint') {
      result.value = normalizeWord(result.value, next.width);
      input.value = formatInteger(result.value, radix.value, next);
    }
    format.value = next;
    if (persist) save((data) => ({ ...data, format: next }));
  }

  function captureDraft() {
    return {
      input: input.value,
      readout: inputReadout.value,
      result: result.value,
      repeat: repeat.value,
      error: error.value,
      historyId: selectedHistory.value,
    };
  }
  let mathDraft = captureDraft();
  let programmerDraft = captureDraft();
  let programmerDraftRadix = radix.value;
  let restoringMode = false;
  let modeRevision = 0;

  function restoreDraft(draft: ReturnType<typeof captureDraft>): void {
    input.value = draft.input;
    inputReadout.value = draft.readout;
    result.value = draft.result;
    repeat.value = draft.repeat;
    error.value = draft.error;
    selectedHistory.value = draft.historyId;
  }

  function restoreMode(mode: CalculatorMode): void {
    restoringMode = true;
    view.mode = mode;
    restoringMode = false;
  }

  watch(
    () => view.mode,
    (next, previous) => {
      if (!restoringMode) {
        modeRevision++;
        save((data) => ({ ...data, mode: next }));
      }
      if (next !== 'programmer' && previous !== 'programmer') return;
      const draft = captureDraft();
      if (next === 'programmer') {
        mathDraft = draft;
        if (programmerDraft.input || programmerDraft.result !== null) {
          restoreDraft(programmerDraft);
          if (programmerDraftRadix !== radix.value) {
            const preferred = radix.value;
            radix.value = programmerDraftRadix;
            changeRadix(preferred, false);
          }
          return;
        }
        const entered = draft.error ? null : evaluate(draft.input, angle.value);
        const value = draft.result ?? (entered?.ok ? entered.value : null);
        if (
          typeof value === 'number' &&
          Number.isSafeInteger(value) &&
          integerValue(BigInt(value), format.value) === BigInt(value)
        ) {
          const integer = normalizeWord(BigInt(value), format.value.width);
          changeInput(formatInteger(integer, radix.value, format.value));
          result.value = integer;
        } else {
          restoreDraft(programmerDraft);
          if (draft.input && !restoringMode)
            showToast(t('widget.calculator.draftRestored'), { kind: 'info' });
        }
      } else {
        programmerDraft = draft;
        programmerDraftRadix = radix.value;
        restoreDraft(mathDraft);
        if (mathDraft.input || mathDraft.result !== null) return;
        const entered = draft.error
          ? null
          : evaluateProgrammer(draft.input, radix.value, format.value);
        const value = draft.result ?? (entered?.ok ? entered.value : null);
        if (typeof value !== 'bigint') return;
        const number = Number(integerValue(value, format.value));
        if (!Number.isSafeInteger(number)) {
          if (!restoringMode) showToast(t('widget.calculator.draftRestored'), { kind: 'info' });
          return;
        }
        changeInput(String(number));
        result.value = number;
      }
    },
    { flush: 'sync' },
  );

  watch(
    () => storage.value.data.value.angle,
    (value) => {
      angle.value = value;
    },
    { immediate: true },
  );
  watch(
    () => storage.value.data.value.format,
    (value) => changeFormat(value, false),
    { immediate: true },
  );
  watch(
    () => storage.value.data.value.radix,
    (value) => changeRadix(value, false),
    { immediate: true },
  );
  watch(
    storage,
    (scope, previous, onCleanup) => {
      let active = true;
      onCleanup(() => {
        active = false;
      });
      if (previous) {
        restoreMode('basic');
        changeInput('');
        mathDraft = captureDraft();
        programmerDraft = captureDraft();
        programmerDraftRadix = radix.value;
        memory.value = 0;
        second.value = false;
        view.historyOpen = false;
      }
      const revision = modeRevision;
      void scope.ready.then(() => {
        if (active && revision === modeRevision) restoreMode(scope.data.value.mode);
      });
    },
    { immediate: true },
  );

  function selectMode(mode: CalculatorMode): void {
    view.mode = mode;
  }

  function recall(entry: HistoryEntry): void {
    restoreMode(entry.mode);
    if (entry.mode === 'programmer') format.value = historyFormat(entry);
    angle.value = entry.angle;
    radix.value = entry.radix;
    input.value = entry.expression;
    result.value = entry.mode === 'programmer' ? BigInt(entry.result) : Number(entry.result);
    const value = entry.mode === 'programmer' ? null : evaluate(entry.expression, entry.angle);
    repeat.value = value?.ok ? value.repeat : undefined;
    error.value = undefined;
    selectedHistory.value = entry.id;
  }

  function flipBit(bit: number): void {
    if (currentBits.value === null || bit < 0 || bit >= format.value.width) return;
    const value = currentBits.value ^ (1n << BigInt(bit));
    changeInput(formatInteger(value, radix.value, format.value));
  }

  function handleKey(action: string): void {
    if (action.startsWith('wrap:')) {
      const name = action.slice(5);
      transform((value) => name + '(' + value + ')', name + '(');
      return;
    }
    if (action.startsWith('int:')) {
      transform((value) => action.slice(4) + '(' + value + ')', action.slice(4) + '(');
      return;
    }
    switch (action) {
      case '=':
        equals();
        return;
      case 'clear': {
        const operand = canClearEntry.value ? lastOperand(input.value, false) : undefined;
        changeInput(operand === undefined ? '' : input.value.slice(0, operand));
        return;
      }
      case 'allClear':
        changeInput('');
        return;
      case 'backspace':
        changeInput(backspaceExpression(activeInput(), programmer.value));
        return;
      case 'negate':
        changeInput(toggleExpressionSign(activeInput()));
        return;
      case 'square':
        transform((value) => '(' + value + ')^2');
        return;
      case 'cube':
        transform((value) => '(' + value + ')^3');
        return;
      case 'reversePower':
        append('revpow');
        return;
      case 'angle': {
        const next = angle.value === 'deg' ? 'rad' : 'deg';
        angle.value = next;
        save((data) => ({ ...data, angle: next }));
        return;
      }
      case 'second':
        second.value = !second.value;
        return;
      case 'mc':
        memory.value = 0;
        return;
      case 'mr':
        enterValue(memory.value);
        return;
      case 'm+':
      case 'm-': {
        const value = currentValue();
        if (typeof value === 'number') {
          const next = memory.value + (action === 'm+' ? value : -value);
          if (Number.isFinite(next)) memory.value = next;
          else error.value = 'not_finite';
        }
        return;
      }
      case 'random':
        enterValue(Math.random());
        return;
      case 'pi':
      case 'e':
        if (result.value !== null || error.value) changeInput(action);
        else append((lastOperand(input.value, false) === undefined ? '' : '*') + action);
        return;
      case 'exponent': {
        const source = activeInput();
        const next = appendExponent(source);
        if (next !== source) changeInput(next);
        return;
      }
      case '%':
        if (lastOperand(activeInput(), false) !== undefined) append(action);
        return;
      case '!':
        transform((value) => '(' + value + ')!');
        return;
      default:
        append(action);
    }
  }

  function paste(text: string): boolean {
    const value = normalizeExpression(text);
    const evaluated = programmer.value
      ? evaluateProgrammer(value, radix.value, format.value)
      : evaluate(value, angle.value);
    if (!evaluated.ok && (evaluated.error === 'empty' || evaluated.error === 'invalid'))
      return false;
    changeInput(value);
    return true;
  }

  function canEnter(action: string): boolean {
    return !programmer.value || !/^[A-F\d]+$/i.test(action) || validDigits(action, radix.value);
  }

  return {
    input,
    result,
    angle,
    radix,
    memory,
    second,
    history,
    selectedHistory,
    programmer,
    display,
    error,
    currentBits,
    format,
    preview,
    canClearEntry,
    changeInput,
    changeRadix,
    changeFormat,
    selectMode,
    recall,
    flipBit,
    handleKey,
    paste,
    canEnter,
    currentValue,
    rawText,
    save,
    binary: computed(() =>
      currentBits.value === null ? null : binaryWord(currentBits.value, format.value.width),
    ),
  };
}
