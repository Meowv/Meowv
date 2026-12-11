import type { FeatureApp } from '@/contracts/feature';
import { centredRect } from '@/shared/windows/geometry';

/** 音乐窗口；播放会话与队列独立于窗口生命周期。 */
export const musicFeature: FeatureApp = {
  id: 'music',
  windows: [
    {
      id: 'music',
      titleKey: 'music.title',
      floating: true,
      desktopApp: true,
      load: () => import('./MusicApp.vue'),
      placement: {
        initialRect: (viewport) => centredRect(1000, 680, viewport),
        minimum: { width: 560, height: 440 },
        aboveDock: true,
        maximizable: true,
      },
      props: (t, payload) => ({
        t,
        lyricsRequest: payload?.startsWith('lyrics:') ? payload : undefined,
      }),
    },
  ],
};
