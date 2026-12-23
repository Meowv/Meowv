import type { WidgetDefinition } from '../contract';

export const cameraDefinition: WidgetDefinition<'camera'> = {
  type: 'camera',
  appId: 'app-camera',
  meta: {
    icon: 'camera',
    order: 82,
    keywords: ['摄像头', '监控', 'camera', 'shexiangtou'],
    labelKey: 'widget.camera',
    source: 'platform',
  },
  card: () => import('./CameraWidget.vue'),
  layout: { defaultSize: 'large', sizes: ['medium', 'large'] },
  interaction: { interactive: true },
  config: {
    default: () => ({ widgetType: 'camera' }),
    normalize: () => ({ widgetType: 'camera' }),
  },
};
