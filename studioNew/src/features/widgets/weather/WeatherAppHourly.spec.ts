import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { defaultT } from '@/i18n';
import WeatherAppHourly from './WeatherAppHourly.vue';
import { previewWeather } from './preview';

it('pans the hourly forecast with a mouse and reaches either edge from the keyboard', async () => {
  const data = previewWeather(defaultT);
  const wrapper = mount(WeatherAppHourly, {
    props: { data, fresh: true, now: data.updatedAt, unit: 'C', language: 'zh', t: defaultT },
  });
  try {
    const strip = wrapper.get<HTMLElement>('.weather-hour-scroll');
    Object.defineProperties(strip.element, {
      clientWidth: { value: 240 },
      scrollWidth: { value: 680 },
      setPointerCapture: { value: vi.fn() },
    });
    const mouse = { pointerId: 1, isPrimary: true, pointerType: 'mouse' };
    await strip.trigger('pointerdown', { ...mouse, button: 0, clientX: 200 });
    await strip.trigger('pointermove', { ...mouse, clientX: 100 });
    expect(strip.element.scrollLeft).toBe(100);
    await strip.trigger('pointercancel', mouse);
    await strip.trigger('pointermove', { ...mouse, clientX: 50 });
    expect(strip.element.scrollLeft).toBe(100);
    await strip.trigger('keydown', { key: 'End' });
    expect(strip.element.scrollLeft).toBeGreaterThanOrEqual(440);
    await strip.trigger('keydown', { key: 'Home' });
    expect(strip.element.scrollLeft).toBe(0);
  } finally {
    wrapper.unmount();
  }
});
