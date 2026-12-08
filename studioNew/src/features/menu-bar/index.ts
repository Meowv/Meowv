import type { FeatureApp } from '@/contracts/feature';
import { authWindowRect } from '@/shared/windows/geometry';

export { default as SystemMenuBar } from './SystemMenuBar.vue';

export const menuBarFeature: FeatureApp = {
  id: 'system-menu',
  windows: [
    {
      id: 'about-system',
      titleKey: 'menuBar.about',
      placement: {
        initialRect: authWindowRect,
        compact: true,
        contentSized: true,
        maximizable: false,
      },
      load: () => import('./AboutSystem.vue'),
      props: (t) => ({ t }),
    },
  ],
};

export type { SystemPanel } from './systemPanel';
