/**
 * 远程组件数据的共享结构。
 *
 * `RemoteState` 刻意采用可辨识联合，而不是 `{ data, loading, error }`：
 * 三个独立布尔值可能同时处于“加载中且就绪且出错”，
 * 这正是跳转后仍有旧旋转动画的来源。任一时刻只有一种状态。
 */

export type RemoteState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'empty' }
  | { status: 'error'; message: string }

export type { TrendingItem, TrendingKind, TrendingPayload, WeatherPayload } from '@/core/api/types'
