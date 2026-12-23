import { reactive } from 'vue';
import { defaultT } from '@/i18n';
import type { Phase } from './playback';

/** 摄像头窗口标题栏共享状态：由 CameraApp 写入，标题栏操作组件只读并触发刷新。 */
export const cameraChrome = reactive({
  visible: false,
  phase: 'idle' as Phase,
  status: defaultT('camera.idle'),
  canRefresh: false,
  refreshing: false,
  refresh: () => {},
});
