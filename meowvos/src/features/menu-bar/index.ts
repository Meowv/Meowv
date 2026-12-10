import type { CSSProperties } from 'vue';
import type { FeatureApp } from '@/contracts/feature';
import { aboutWindowRect } from '@/shared/windows/geometry';
import AboutGithubAction from './AboutGithubAction.vue';

export { default as SystemMenuBar } from './SystemMenuBar.vue';

const GITHUB_URL = 'https://github.com/Meowv/meowv.com';

/** 品牌卡片的入场比默认窗口更快、缩放更轻；标题栏与内容共用同一块玻璃。 */
const aboutFrameStyle = {
  '--window-enter-duration': '200ms',
  '--window-enter-scale': '0.96',
} as CSSProperties;

export const menuBarFeature: FeatureApp = {
  id: 'system-menu',
  windows: [
    {
      id: 'about-system',
      titleKey: 'menuBar.about',
      placement: {
        initialRect: aboutWindowRect,
        compact: true,
        contentSized: true,
        maximizable: false,
      },
      load: () => import('./AboutSystem.vue'),
      props: (t) => ({ t }),
      context: ({ t }) => ({
        headerStyle: { background: 'transparent' },
        frameStyle: aboutFrameStyle,
        exitAnimation: 180,
        titleAction: {
          component: AboutGithubAction,
          props: { label: t('about.github'), url: GITHUB_URL },
        },
      }),
    },
  ],
};

export type { SystemPanel } from './systemPanel';
