import { reactive } from 'vue'

export const CALCULATOR_MODES = ['basic', 'scientific', 'programmer'] as const
export type CalculatorMode = typeof CALCULATOR_MODES[number]

export interface CalculatorWindowState {
  mode: CalculatorMode
  historyOpen: boolean
  bitsVisible: boolean
  canDeleteHistory: boolean
  deleteSelectedHistory?: () => void
}

export function createCalculatorWindowState(): CalculatorWindowState {
  return reactive({ mode: 'basic', historyOpen: false, bitsVisible: true, canDeleteHistory: false })
}

export function calculatorWindowSize({ mode, historyOpen, bitsVisible }: CalculatorWindowState) {
  const historyWidth = historyOpen && mode !== 'programmer' ? 240 : 0
  if (mode === 'scientific') return { width: 820 + historyWidth, height: 540 }
  if (mode === 'programmer') return { width: 600, height: bitsVisible ? 740 : 630 }
  return { width: 320 + historyWidth, height: 540 }
}
