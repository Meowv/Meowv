/**
 * 全局屏蔽浏览器原生右键菜单。
 *
 * 只在捕获阶段调用 preventDefault：不调用 stopPropagation，也不调用
 * stopImmediatePropagation，因此桌面、Dock、模态框与下拉框的自定义右键菜单
 * 仍能正常收到同一个事件。连接在 window 上，覆盖所有路由页面、Teleport
 * 浮层以及输入框等交互区域。
 *
 * @returns 取消屏蔽的函数，便于测试或按需恢复。
 */
export function disableNativeContextMenu(target: EventTarget = window): () => void {
  const prevent = (event: Event): void => {
    event.preventDefault();
  };

  target.addEventListener('contextmenu', prevent, true);
  return () => target.removeEventListener('contextmenu', prevent, true);
}
