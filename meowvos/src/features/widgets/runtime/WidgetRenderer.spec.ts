import { createPinia } from 'pinia';
import { mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { meowvOSApi } from '@/core/api';
import type { WidgetType } from '@/domain/widget';
import { defaultT } from '@/i18n';
import { WIDGET_REGISTRY } from '../registry';
import WidgetRenderer from './WidgetRenderer.vue';

afterEach(() => vi.restoreAllMocks());

it.each(WIDGET_REGISTRY)(
  'loads the $type preview through the registry',
  async ({ type, layout }) => {
    const weather = vi.spyOn(meowvOSApi.weather, 'get');
    const weibo = vi.spyOn(meowvOSApi.weibo, 'hot');
    const view = mount(WidgetRenderer, {
      global: { plugins: [createPinia()] },
      props: {
        item: {
          type: 'widget',
          id: 'preview',
          title: '',
          widgetType: type,
          widgetSize: layout.defaultSize,
        },
        language: 'zh',
        preview: true,
        t: defaultT,
      },
    });
    try {
      const body = view.get(`[data-widget-body="${type}"]`);
      expect(body.attributes()).toHaveProperty('inert');
      await vi.waitFor(() => expect(body.element.children).toHaveLength(1), { timeout: 5000 });
      expect(body.text()).not.toContain(defaultT('widget.unknownType'));
      for (const request of [weather, weibo])
        expect(request).not.toHaveBeenCalled();
    } finally {
      view.unmount();
    }
  },
);

it('reports unknown persisted types without loading a card', () => {
  const view = mount(WidgetRenderer, {
    props: {
      item: { type: 'widget', id: 'unknown', title: '', widgetType: 'constructor' as WidgetType },
      language: 'zh',
      t: defaultT,
    },
  });
  expect(view.text()).toContain(defaultT('widget.unknownType'));
  view.unmount();
});
