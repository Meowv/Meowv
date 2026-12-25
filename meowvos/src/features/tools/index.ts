import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';

import { shallowRef, type ShallowRef } from 'vue';
import type { WindowGateway } from '@/contracts/windows';
export type Delivery = { file: File; target: 'pdf' | 'image' };
const deliveries = new WeakMap<WindowGateway, ShallowRef<Delivery | undefined>>();
function inbox(windows: WindowGateway) {
  let channel = deliveries.get(windows);
  if (!channel) {
    channel = shallowRef<Delivery>();
    deliveries.set(windows, channel);
  }
  return channel;
}
export function editInTools(windows: WindowGateway, file: File, target: Delivery['target']) {
  if (!windows.openFeature?.('tools')) return;
  inbox(windows).value = { file, target };
}

const guards = new WeakMap<object, () => boolean>();
export const toolsFeature: FeatureApp = {
  id: 'tools',
  windows: [
    {
      id: 'tools',
      titleKey: 'tools.title',
      floating: true,
      desktopApp: true,
      placement: {
        initialRect: (viewport) => centredRect(750, 490, viewport),
        minimum: { width: 360, height: 320 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./ToolsApp.vue'),
      context: ({ windows, isForeground, t, visible, suspended }) => ({
        props: {
          t,
          inbox: inbox(windows),
          isForeground,
          visible: visible && !suspended,
          register: (guard?: () => boolean) =>
            guard ? guards.set(windows, guard) : guards.delete(windows),
        },
        beforeClose: () => guards.get(windows)?.() ?? true,
      }),
    },
  ],
};
