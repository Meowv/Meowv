import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import WidgetRenderer from './WidgetRenderer.vue';

const { load } = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../registry', () => ({
  WIDGET_REGISTRY: [{ type: 'weather', card: load }],
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('distinguishes a delayed card module from a failed card module', async () => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  let rejectLoad!: (error: Error) => void;
  load.mockImplementation(
    () =>
      new Promise((_resolve, reject) => {
        rejectLoad = reject;
      }),
  );
  const wrapper = mount(WidgetRenderer, {
    props: {
      item: { id: 'weather', type: 'widget', title: 'Weather', widgetType: 'weather' },
      language: 'zh',
      t: (key) => key,
    },
  });
  try {
    vi.advanceTimersByTime(100);
    await flushPromises();
    expect(wrapper.get('[data-widget-card-status="loading"]').text()).toBe('widget.cardLoading');
    rejectLoad(new Error('test chunk failed'));
    await flushPromises();
    expect(wrapper.get('[data-widget-card-status="error"]').text()).toBe('widget.cardLoadFailed');
    expect(wrapper.find('[data-widget-card-status="loading"]').exists()).toBe(false);
  } finally {
    wrapper.unmount();
  }
});
