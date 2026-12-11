/** 毫秒转 `m:ss`；未知时长返回占位符。 */
export function formatDuration(ms: number | null | undefined, placeholder = '--:--'): string {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return placeholder;
  const total = Math.round(ms / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}
