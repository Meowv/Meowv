import type { FeatureApp } from '@/contracts/feature';
import { centredRect, clampWindowRect } from '@/shared/windows/geometry';
import SidebarAction from '@/shared/ui/desktop-window/SidebarAction.vue';
import { windowSidebarState } from '@/shared/ui/desktop-window/sidebar';

import { customRef, type Ref } from 'vue';
import type { WindowGateway } from '@/contracts/windows';
export type DeliveryTarget =
  | 'pdf'
  | 'image'
  | 'json'
  | 'text-json-diff'
  | 'encoding-converter'
  | 'simplified-traditional-converter'
  | 'qr-code';
export type Delivery = { file: File; target: DeliveryTarget };
// 每个窗口宿主独立排队。目标确认或用户明确取消前，后续投递不能覆盖队首。
const deliveries = new WeakMap<WindowGateway, Ref<Delivery | undefined>>();
function inbox(windows: WindowGateway) {
  let channel = deliveries.get(windows);
  if (!channel) {
    const queue: Delivery[] = [];
    channel = customRef<Delivery | undefined>((track, trigger) => ({
      get() {
        track();
        return queue[0];
      },
      set(value) {
        if (value) queue.push(value);
        else queue.shift();
        trigger();
      },
    }));
    deliveries.set(windows, channel);
  }
  return channel;
}
export function editInTools(windows: WindowGateway, file: File, target: Delivery['target']) {
  if (windows.openFeature?.('tools')) inbox(windows).value = { file, target };
}

const minimum = { width: 360, height: 340 };
const guards = new WeakMap<object, () => boolean | Promise<boolean>>();
export const toolsFeature: FeatureApp = {
  id: 'tools',
  windows: [
    {
      id: 'tools',
      titleKey: 'tools.title',
      floating: true,
      desktopApp: true,
      placement: {
        initialRect: (viewport) =>
          clampWindowRect(centredRect(1180, 760, viewport), viewport, minimum),
        minimum,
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
          register: (guard?: () => boolean | Promise<boolean>) =>
            guard ? guards.set(windows, guard) : guards.delete(windows),
        },
        beforeClose: () => guards.get(windows)?.() ?? true,
        titleAction: {
          component: SidebarAction,
          props: {
            state: windowSidebarState('tools'),
            t,
            controls: 'tools-app-sidebar',
          },
        },
        titleActionStart: true,
      }),
    },
  ],
};
