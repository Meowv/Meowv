import ChatProfile from './ChatProfile.vue';
import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';
export { useDesktopChat } from './host';

export const chatFeature: FeatureApp = {
  id: 'chat',
  windows: [
    {
      id: 'chat',
      floating: true,
      desktopApp: true,
      titleKey: 'chat.title',
      placement: {
        initialRect: (v) => centredRect(900, 640, v),
        minimum: { width: 480, height: 360 },
        aboveDock: true,
        maximizable: true,
        maximizeToFullscreen: true,
      },
      load: () => import('./ChatApp.vue'),
      context: ({ visible, isForeground, windows }) => ({
        titleAction: {
          component: ChatProfile,
          props: { openProfile: () => windows.openFeature?.('settings', `profile:${Date.now()}`) },
        },
        props: { visible, isForeground, login: () => windows.openFeature?.('auth') },
      }),
    },
  ],
};
