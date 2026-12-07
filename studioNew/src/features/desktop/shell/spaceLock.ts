/**
 * 长按空格锁屏的阶段与时序。
 *
 * 一条时间线只有三个可见阶段：
 *   • `holding`  —— rAF 把 0→1 的进度写进 CSS 变量，圆环顺时针填充；
 *   • `complete` —— 停在满圈，让「已到阈值」先被看见，再盖上锁屏；
 *   • `settling` —— 未达阈值松开，圆环收回后卸载。
 *
 * 时序常量放在这里而不是组件里：外壳负责计时触发，提示只负责把同一段时间画出来。
 */

export type SpaceLockPhase = 'idle' | 'holding' | 'settling' | 'complete';

/** 按住多久触发锁屏。 */
export const SPACE_LOCK_HOLD_MS = 1000;

/** 到达阈值后满格状态停留多久，之后才显示锁屏。 */
export const SPACE_LOCK_CONFIRM_MS = 120;

/** 未达阈值松开时，进度回退与提示淡出的时长。 */
export const SPACE_LOCK_SETTLE_MS = 160;
