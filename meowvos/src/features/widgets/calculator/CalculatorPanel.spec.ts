import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, h, shallowRef } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import {
  createWindowCommandRegistry,
  WINDOW_COMMAND_BIND,
  type WindowCommandProvider,
} from '@/shared/windows/commands';
import { defaultT } from '@/i18n';
import { BOOT_RESULT_KEY } from '@/contracts/boot';
import { ScopedStorage } from '@/core/storage/scopedStorage';
import { MemoryStorageAdapter } from '@/core/storage/storage';
import CalculatorPanel from './CalculatorPanel.vue';
import CalculatorTitleAction from './CalculatorTitleAction.vue';
import { createCalculatorWindowState } from './calculatorState';

const mounted: VueWrapper[] = [];

afterEach(() => {
  mounted.splice(0).forEach((wrapper) => wrapper.unmount());
});

function openCalculator(scope?: ScopedStorage) {
  const detailState = createCalculatorWindowState();
  const commands = createWindowCommandRegistry(
    () => true,
    () => 0,
  );
  const resizeTo = vi.fn();
  const props = { detailState, t: defaultT };
  const wrapper = mount(
    defineComponent({
      render: () =>
        h('div', { 'data-window-host': '' }, [
          h('div', { 'data-window-frame': '' }, [
            h(CalculatorTitleAction, props),
            h(CalculatorPanel, {
              ...props,
              language: 'zh',
              resizeTo,
              item: { id: 'calc', type: 'widget', title: 'Calculator', widgetType: 'calculator' },
              host: { canAddWidget: () => true, addWidget() {}, updateConfig() {} },
            }),
          ]),
        ]),
    }),
    {
      attachTo: document.body,
      global: {
        provide: {
          [BOOT_RESULT_KEY as symbol]: { scopeStorage: shallowRef(scope ?? null) },
          [WINDOW_COMMAND_BIND as symbol]: (provider: WindowCommandProvider) =>
            commands.register('calculator', provider),
        },
      },
    },
  );
  mounted.push(wrapper);
  const key = (action: string) => wrapper.get('[data-calculator-key="' + action + '"]');
  return {
    wrapper,
    detailState,
    resizeTo,
    key,
    commands,
    type: async (...actions: string[]) => {
      for (const action of actions) await key(action).trigger('click');
    },
    readout: () => wrapper.get('[data-calculator-result]').text(),
    keyboard: (key: string, modifiers = {}) =>
      wrapper.get('[data-calculator-panel]').trigger('keydown', { key, ...modifiers }),
  };
}

it('keeps successful calculations in shared, account-scoped history and restores entries', async () => {
  const storage = new MemoryStorageAdapter();
  const scope = (userId: string) =>
    new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId });
  const account = scope('first');
  const first = openCalculator(account);
  const second = openCalculator(account);
  await first.type('2', '0', '0', '+', '1', '0', '%', '=');
  expect(first.readout()).toBe('220');
  expect(first.wrapper.get('[data-calculator-expression]').text()).toBe('200+10%');
  await first.keyboard('Enter');
  expect(first.readout()).toBe('240');
  await first.type('clear', '2', '/', '0', '=');
  expect(first.readout()).toBe('计算错误');
  await first.wrapper.get('[data-calculator-history-toggle]').trigger('click');
  await second.wrapper.get('[data-calculator-history-toggle]').trigger('click');
  await flushPromises();
  expect(first.resizeTo).toHaveBeenLastCalledWith(560, 540, { width: 280, height: 400 });
  expect(first.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(2);
  expect(second.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(2);
  await second.wrapper.findAll('[data-calculator-history-entry]')[1]!.trigger('click');
  expect(second.readout()).toBe('220');

  const reloaded = openCalculator(scope('first'));
  const other = openCalculator(scope('second'));
  await reloaded.wrapper.get('[data-calculator-history-toggle]').trigger('click');
  await other.wrapper.get('[data-calculator-history-toggle]').trigger('click');
  await flushPromises();
  expect(reloaded.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(2);
  expect(other.wrapper.text()).toContain('暂无计算记录');
  const remove = first.wrapper.get('[aria-label="删除选中记录"]');
  expect(remove.attributes()).toHaveProperty('disabled');
  await first.wrapper.findAll('[data-calculator-history-entry]')[1]!.trigger('click');
  await remove.trigger('click');
  await flushPromises();
  expect(first.readout()).toBe('220');
  expect(second.wrapper.findAll('[data-calculator-history-entry]')).toHaveLength(1);
  expect(second.wrapper.get('[data-calculator-history-entry]').text()).toContain('240');
  expect(remove.attributes()).toHaveProperty('disabled');
  expect(
    (await account.getJson<{ history: Array<{ result: string }> }>('calculator'))?.history.map(
      (entry) => entry.result,
    ),
  ).toEqual(['240']);
});

it('shares mode, result, window sizing and history between the app menu and title', async () => {
  const calc = openCalculator();
  const run = (id: string) => calc.commands.open('calculator')?.run(id, 'menu');
  expect(run('view.mode.scientific')).toBe(true);
  await flushPromises();
  expect(calc.detailState.mode).toBe('scientific');
  await calc.type('7', '+', '8', '=');
  expect(run('view.history')).toBe(true);
  await flushPromises();
  expect(calc.resizeTo).toHaveBeenLastCalledWith(1060, 560, { width: 600, height: 440 });
  expect(calc.readout()).toBe('15');
  const toggle = calc.wrapper.get('[data-calculator-history-toggle]');
  expect(toggle.attributes('aria-pressed')).toBe('true');
  await toggle.trigger('click');
  const checks = calc.commands.entries('calculator').filter((command) => command.checked);
  expect(checks.map((command) => command.id)).toEqual(['view.mode.scientific']);
});

it('uses the mode menu and focused keyboard, with live bit editing and radix conversion', async () => {
  const calc = openCalculator();
  const modeButton = calc.wrapper.get('[data-calculator-mode-toggle]');
  await modeButton.trigger('click');
  const menu = calc.wrapper.get('[role="menu"]');
  expect(menu.element.parentElement).toBe(calc.wrapper.element);
  await modeButton.trigger('pointerdown');
  await modeButton.trigger('click');
  expect(calc.wrapper.find('[role="menu"]').exists()).toBe(false);
  await modeButton.trigger('click');
  const scientific = [...document.querySelectorAll<HTMLElement>('[role="menuitemradio"]')].find(
    (item) => item.textContent?.trim() === '科学',
  );
  scientific!.click();
  await flushPromises();
  expect(calc.detailState.mode).toBe('scientific');
  expect(calc.resizeTo).toHaveBeenLastCalledWith(820, 560, { width: 600, height: 440 });
  await calc.type('3', '0', 'wrap:sin', '=');
  expect(calc.readout()).toBe('0.5');
  await calc.type('m+', 'clear', 'mr');
  expect(calc.readout()).toBe('0.5');
  await calc.type('second');
  expect(calc.wrapper.find('[data-calculator-key="wrap:asin"]').exists()).toBe(true);

  await calc.keyboard('3', { ctrlKey: true });
  expect(calc.detailState.mode).toBe('programmer');
  expect(calc.resizeTo).toHaveBeenLastCalledWith(600, 740, { width: 480, height: 580 });
  expect(calc.wrapper.findAll('[data-calculator-bit]')).toHaveLength(64);
  expect(calc.key('F').attributes()).toHaveProperty('disabled');
  await calc.wrapper.get('[data-calculator-radix="16"]').trigger('click');
  await calc.type('FF', 'AND', 'F', '=');
  expect(calc.readout()).toBe('F16');
  await calc.wrapper.get('[data-calculator-bit="63"]').trigger('click');
  expect(calc.readout()).toBe('800000000000000F16');
  await calc.wrapper.get('[data-calculator-radix="10"]').trigger('click');
  expect(calc.readout()).toBe('−922337203685477579310');
  const hideBits = calc.wrapper.findAll('button').find((button) => button.text() === '隐藏二进制');
  await hideBits!.trigger('click');
  expect(calc.resizeTo).toHaveBeenLastCalledWith(600, 630, { width: 480, height: 490 });
  expect(calc.wrapper.find('[data-calculator-bit]').exists()).toBe(false);
  await calc.keyboard('1', { ctrlKey: true });
  expect(calc.readout()).toBe('0.5');
  await calc.keyboard('3', { ctrlKey: true });
  expect(calc.readout()).toBe('−922337203685477579310');
});

it('remembers mode and radix across windows, without restoring the expression', async () => {
  const storage = new MemoryStorageAdapter();
  const scope = () =>
    new ScopedStorage(storage, { serverOrigin: 'https://example.test', userId: 'prefs' });
  const original = openCalculator(scope());
  await original.keyboard('3', { ctrlKey: true });
  await original.wrapper.get('[data-calculator-radix="16"]').trigger('click');
  await original.type('FF');
  await flushPromises();
  const reopened = openCalculator(scope());
  await flushPromises();
  expect(reopened.detailState.mode).toBe('programmer');
  expect(reopened.readout()).toBe('016');
});

it('flips the current number each time without adding parentheses', async () => {
  const calc = openCalculator();
  expect(calc.key('clear').text()).toBe('AC');
  await calc.type('4', 'negate');
  expect(calc.key('clear').text()).toBe('C');
  expect(calc.readout()).toBe('−4');
  await calc.type('negate');
  expect(calc.readout()).toBe('4');
  await calc.type('-', '2', 'negate', '=');
  expect(calc.readout()).toBe('6');
  await calc.type('negate', 'negate');
  expect(calc.readout()).toBe('6');
});

it('normalizes basic input before evaluation and clears only the active operand with C', async () => {
  const calc = openCalculator();
  await calc.type('*', '5', '+', '*', '2', '=');
  expect(calc.readout()).toBe('10');
  await calc.type('.', '5', '*', '2', '=');
  expect(calc.readout()).toBe('1');
  await calc.type('0', '0', '5', '+', '9', 'clear', '2', '=');
  expect(calc.readout()).toBe('7');
});

it('uses the signed operand for scientific keys and preserves the typed expression on errors', async () => {
  const calc = openCalculator();
  await calc.keyboard('2', { ctrlKey: true });
  await calc.type('-', '3', 'square');
  expect(calc.wrapper.get('[data-calculator-expression] sup').text()).toBe('2');
  expect(calc.readout()).toBe('9');
  expect(calc.wrapper.find('[data-calculator-history-entry]').exists()).toBe(false);
  await calc.type('=');
  expect(calc.readout()).toBe('9');

  await calc.type('9', 'negate', 'wrap:sqrt', '=');
  expect(calc.readout()).toBe('计算错误');
  expect(calc.wrapper.get('[data-calculator-expression]').text()).toContain('√');
  await calc.type('clear', '-', '3', '!', '=');
  expect(calc.readout()).toBe('计算错误');
  await calc.type('clear', '-', '6', '0', 'wrap:cos', '=');
  expect(calc.readout()).toBe('0.5');

  await calc.type('clear', '2', 'exponent', '3', 'exponent');
  expect(calc.wrapper.get('[data-calculator-expression]').text()).toContain('2×103');
  expect(calc.readout()).toBe('2000');
  await calc.wrapper.get('[data-calculator-expression]').trigger('click');
  const editor = calc.wrapper.get<HTMLInputElement>('[data-calculator-editor]');
  expect(editor.element.value).toBe('2e3');
  await editor.setValue('sqrt(81)+2^3');
  await editor.trigger('keydown', { key: 'Enter' });
  expect(calc.readout()).toBe('17');
});

it('protects incomplete programmer input and shares history across all modes', async () => {
  const calc = openCalculator();
  await calc.keyboard('3', { ctrlKey: true });
  await calc.type('-', '1', 'int:NOT', '=');
  expect(calc.readout()).toBe('010');

  await calc.type('clear', '-', '7', '/', '2', '+');
  expect(calc.wrapper.get('[data-calculator-bit="0"]').attributes()).toHaveProperty('disabled');
  await calc.wrapper.get('[data-calculator-radix="16"]').trigger('click');
  expect(calc.wrapper.get('[data-calculator-bit="0"]').attributes()).toHaveProperty('disabled');
  await calc.type('1', '=');
  expect(calc.readout()).toBe('FFFFFFFFFFFFFFFE16');

  await calc.wrapper.get('[data-calculator-history-toggle]').trigger('click');
  await flushPromises();
  expect(calc.wrapper.get('[data-calculator-history-entry]').text()).toContain('HEX · 64 bit');
  await calc.wrapper.get('[data-calculator-radix="2"]').trigger('click');
  expect(calc.key('2').attributes()).toHaveProperty('disabled');
});
