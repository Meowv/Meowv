import { mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { expect, it } from 'vitest';
import { defaultT } from '@/i18n';
import { useWorldClock } from './useWorldClock';
import type { WorldClockEntry } from '../types';

const Harness = defineComponent({
  props: {
    entries: { type: Array as () => WorldClockEntry[], required: true },
    now: { type: Date, required: true },
    language: { type: String, default: 'zh' },
    zone: { type: String, default: 'Asia/Shanghai' },
  },
  setup(props) {
    const { local, readings } = useWorldClock({
      entries: () => props.entries,
      now: () => props.now,
      language: () => props.language,
      timeZone: () => props.zone,
      t: defaultT,
    });
    return () =>
      h('div', [
        h('span', { class: 'local' }, local.value.time),
        h('span', { class: 'local-zone' }, local.value.zoneLabel),
        h('span', { class: 'local-offset' }, local.value.offset),
        ...readings.value.map((reading) =>
          h(
            'span',
            { class: 'card', 'data-id': reading.id },
            [
              reading.city,
              reading.country,
              reading.time,
              reading.offset,
              reading.difference,
              reading.dayLabel,
              String(reading.daytime),
            ].join('|'),
          ),
        ),
      ]);
  },
});

const entries: WorldClockEntry[] = [
  { id: 'tokyo', timezone: 'Asia/Tokyo' },
  { id: 'new-york', timezone: 'America/New_York' },
  { id: 'london', timezone: 'Europe/London' },
];

function render(props: Partial<InstanceType<typeof Harness>['$props']> = {}) {
  return mount(Harness, {
    props: { entries, now: new Date('2026-12-14T23:30:00Z'), ...props },
  });
}

it('renders the local clock from the configured zone', () => {
  const view = render();
  expect(view.get('.local').text()).toBe('07:30:00');
  expect(view.get('.local-offset').text()).toBe('UTC+08:00');
  expect(view.get('.local-zone').text()).toBe('中国（北京／上海）');
});

it('keeps the saved order and reads every city at the same instant', () => {
  const view = render();
  expect(view.findAll('.card').map((card) => card.attributes('data-id'))).toEqual([
    'tokyo',
    'new-york',
    'london',
  ]);
  expect(view.get('[data-id="tokyo"]').text()).toBe(
    '东京|日本|08:30:00|UTC+09:00|+1 小时|今天|true',
  );
  expect(view.get('[data-id="new-york"]').text()).toBe(
    '纽约|美国|18:30:00|UTC-05:00|-13 小时|昨天|false',
  );
  expect(view.get('[data-id="london"]').text()).toBe(
    '伦敦|英国|23:30:00|UTC+00:00|-8 小时|昨天|false',
  );
});

it('switches city names with the language and drops unknown entries', () => {
  const view = render({
    language: 'en',
    entries: [...entries, { id: 'unknown', timezone: 'Not/AZone' }],
  });
  expect(view.get('[data-id="tokyo"]').text()).toContain('Tokyo|Japan');
  expect(view.findAll('.card')).toHaveLength(3);
});

it('recomputes when the shared clock ticks', async () => {
  const view = render();
  await view.setProps({ now: new Date('2026-12-14T23:30:01Z') });
  expect(view.get('[data-id="tokyo"]').text()).toContain('08:30:01');
});
