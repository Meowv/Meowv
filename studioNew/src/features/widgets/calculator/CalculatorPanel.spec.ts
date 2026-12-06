import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { defineComponent, h, shallowRef } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { defaultT } from '@/i18n'
import { BOOT_RESULT_KEY } from '@/contracts/boot'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { MemoryStorageAdapter } from '@/core/storage/storage'
import CalculatorPanel from './CalculatorPanel.vue'
import CalculatorTitleAction from './CalculatorTitleAction.vue'
import { createCalculatorWindowState } from './calculatorState'

const mounted: VueWrapper[] = []

afterEach(() => {
  mounted.splice(0).forEach(wrapper => wrapper.unmount())
})

function openCalculator(scope?: ScopedStorage) {
  const detailState = createCalculatorWindowState()
  const resizeTo = vi.fn()
  const props = { detailState, t: defaultT }
  const wrapper = mount(defineComponent({
    render: () => h('div', { 'data-window-host': '' }, [h('div', { 'data-window-frame': '' }, [
      h(CalculatorTitleAction, props),
      h(CalculatorPanel, {
        ...props, language: 'zh', resizeTo,
        item: { id: 'calc', type: 'widget', title: 'Calculator', widgetType: 'calculator' },
        host: { canAddWidget: () => true, addWidget() {}, updateConfig() {} },
      }),
    ])]),
  }), {
    attachTo: document.body,
    global: { provide: { [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef(scope ?? null) } } },
  })
  mounted.push(wrapper)
  const key = (action: string) => wrapper.get('[data-calculator-key="' + action + '"]')
  return {
    wrapper, detailState, resizeTo, key,
    type: async (...actions: string[]) => {
      for (const action of actions) await key(action).trigger('click')
    },
    readout: () => wrapper.get('[data-calculator-result]').text(),
    keyboard: (key: string, modifiers = {}) =>
      wrapper.get('[data-calculator-panel]').trigger('keydown', { key, ...modifiers }),
  }
}

it('keeps successful calculations in shared, account-scoped history and restores entries', async () => {
  const storage = new MemoryStorageAdapter()
  const scope = (userId: string) => new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId })
  const account = scope('first')
  const first = openCalculator(account)
  const second = openCalculator(account)
  await first.type('2', '0', '0', '+', '1', '0', '%', '=')
  expect(first.readout()).toBe('220')
  expect(first.wrapper.get('[data-calculator-expression]').text()).toBe('200+10%')
  await first.keyboard('Enter')
  expect(first.readout()).toBe('240')
  await first.type('clear', '2', '/', '0', '=')
  expect(first.readout()).toBe('计算错误')
  await first.wrapper.get('[data-calculator-history-toggle]').trigger('click')
  await second.wrapper.get('[data-calculator-history-toggle]').trigger('click')
  await flushPromises()
  expect(first.resizeTo).toHaveBeenLastCalledWith(560, 540)
  expect(first.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(2)
  expect(second.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(2)
  await second.wrapper.findAll('[data-calculator-history-entry]')[1]!.trigger('click')
  expect(second.readout()).toBe('220')

  const reloaded = openCalculator(scope('first'))
  const other = openCalculator(scope('second'))
  await reloaded.wrapper.get('[data-calculator-history-toggle]').trigger('click')
  await other.wrapper.get('[data-calculator-history-toggle]').trigger('click')
  await flushPromises()
  expect(reloaded.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(2)
  expect(other.wrapper.text()).toContain('暂无计算记录')
  const remove = first.wrapper.get('[aria-label="删除选中记录"]')
  expect(remove.attributes()).toHaveProperty('disabled')
  await first.wrapper.findAll('[data-calculator-history-entry]')[1]!.trigger('click')
  await remove.trigger('click')
  await flushPromises()
  expect(first.readout()).toBe('220')
  expect(second.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(1)
  expect(second.wrapper.get('[data-calculator-history-entry]').text()).toContain('240')
  expect(remove.attributes()).toHaveProperty('disabled')
  expect((await account.getJson<{ history: Array<{ result: string }> }>('calculator'))?.history.map(entry => entry.result))
    .toEqual(['240'])
})

it('uses the mode menu and focused keyboard, with live bit editing and radix conversion', async () => {
  const calc = openCalculator()
  const modeButton = calc.wrapper.get('[data-calculator-mode-toggle]')
  await modeButton.trigger('click')
  const menu = calc.wrapper.get('[role="menu"]')
  expect(menu.element.parentElement).toBe(calc.wrapper.element)
  await modeButton.trigger('pointerdown')
  await modeButton.trigger('click')
  expect(calc.wrapper.find('[role="menu"]').exists()).toBe(false)
  await modeButton.trigger('click')
  const scientific = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find(
    item => item.textContent?.trim() === '科学',
  )
  scientific!.click()
  await flushPromises()
  expect(calc.detailState.mode).toBe('scientific')
  expect(calc.resizeTo).toHaveBeenLastCalledWith(820, 540)
  await calc.type('3', '0', 'wrap:sin', '=')
  expect(calc.readout()).toBe('0.5')
  await calc.type('m+', 'clear', 'mr')
  expect(calc.readout()).toBe('0.5')
  await calc.type('second')
  expect(calc.wrapper.find('[data-calculator-key="wrap:asin"]').exists()).toBe(true)

  await calc.keyboard('3', { ctrlKey: true })
  expect(calc.detailState.mode).toBe('programmer')
  expect(calc.resizeTo).toHaveBeenLastCalledWith(600, 740)
  expect(calc.wrapper.findAll('[data-calculator-bit]')).toHaveLength(64)
  expect(calc.key('F').attributes()).toHaveProperty('disabled')
  const radix = calc.wrapper.findAll('button').find(button => button.text() === '16')
  await radix!.trigger('click')
  await calc.type('FF', 'AND', 'F', '=')
  expect(calc.readout()).toBe('F16')
  await calc.wrapper.get('[data-calculator-bit="63"]').trigger('click')
  expect(calc.readout()).toBe('800000000000000F16')
  const decimal = calc.wrapper.findAll('button').find(button => button.text() === '10')
  await decimal!.trigger('click')
  expect(calc.readout()).toBe('−922337203685477579310')
  const hideBits = calc.wrapper.findAll('button').find(button => button.text() === '隐藏二进制')
  await hideBits!.trigger('click')
  expect(calc.resizeTo).toHaveBeenLastCalledWith(600, 630)
  expect(calc.wrapper.find('[data-calculator-bit]').exists()).toBe(false)
  await calc.keyboard('1', { ctrlKey: true })
  expect(calc.readout()).toBe('0.5')
  await calc.keyboard('3', { ctrlKey: true })
  expect(calc.readout()).toBe('−922337203685477579310')
})

it('remembers mode and radix across windows, without restoring the expression', async () => {
  const storage = new MemoryStorageAdapter()
  const scope = () => new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId: 'prefs' })
  const original = openCalculator(scope())
  await original.keyboard('3', { ctrlKey: true })
  await original.wrapper.findAll('button').find(button => button.text() === '16')!.trigger('click')
  await original.type('FF')
  await flushPromises()
  const reopened = openCalculator(scope())
  await flushPromises()
  expect(reopened.detailState.mode).toBe('programmer')
  expect(reopened.readout()).toBe('016')
})

it('flips the current number each time without adding parentheses', async () => {
  const calc = openCalculator()
  expect(calc.key('clear').text()).toBe('C')
  await calc.type('4', 'negate')
  expect(calc.readout()).toBe('−4')
  await calc.type('negate')
  expect(calc.readout()).toBe('4')
  await calc.type('-', '2', 'negate', '=')
  expect(calc.readout()).toBe('6')
  await calc.type('negate', 'negate')
  expect(calc.readout()).toBe('6')
})
