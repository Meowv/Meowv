// 视口变化只保留最新快照。绘图期间限制全场景校验频率，显式保存前同步提交。
export function sceneUpdates() {
  let pending: (() => void) | undefined;
  let timer: number | undefined;
  function cancel() {
    clearTimeout(timer);
    timer = undefined;
    pending = undefined;
  }
  function flush() {
    const task = pending;
    cancel();
    task?.();
  }
  function schedule(contentChanged: boolean, task: () => void) {
    pending = task;
    if (contentChanged && timer === undefined) timer = window.setTimeout(flush, 150);
  }
  return { flush, cancel, schedule };
}
