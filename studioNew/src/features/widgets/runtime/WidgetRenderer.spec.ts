import { mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { studioApi } from '@/core/api';
import type { WidgetType } from '@/domain/widget';
import { defaultT } from '@/i18n';
import { WIDGET_REGISTRY } from '../registry';
import WidgetRenderer from './WidgetRenderer.vue';

afterEach(() => vi.restoreAllMocks());

it.each(WIDGET_REGISTRY)(
  'loads the $type preview through the registry',
  async ({ type, layout }) => {
    const weather = vi.spyOn(studioApi.weather, 'get');
    const github = vi.spyOn(studioApi.trending, 'github');
    const weibo = vi.spyOn(studioApi.trending, 'weibo');
    const trending = vi.spyOn(studioApi.trending, 'list');
    const view = mount(WidgetRenderer, {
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
      await vi.waitFor(() => expect(body.element.children).toHaveLength(1));
      expect(body.text()).not.toContain(defaultT('widget.unknownType'));
      for (const request of [weather, github, weibo, trending])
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
