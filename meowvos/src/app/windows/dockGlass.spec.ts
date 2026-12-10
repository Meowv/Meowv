import { expect, it } from 'vitest';

const sources = import.meta.glob<string>(['/src/app/windows/WindowDock.vue'], {
  eager: true,
  query: '?raw',
  import: 'default',
});
const source = sources['/src/app/windows/WindowDock.vue']!;
const style = source.match(/<style scoped>([\s\S]*?)<\/style>/)?.[1] ?? '';

function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return style.match(new RegExp(`${escaped}\\s*\\{([^{}]*)\\}`))?.[1] ?? '';
}

const tray = rule('.window-dock-tray');
const dropTarget = rule('.window-dock-tray.is-drop-target');
const reducedMotion =
  style.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? '';

it('程序坞托盘保留毛玻璃模糊并复用全局主题变量', () => {
  expect(tray).toMatch(/backdrop-filter:\s*blur\(var\(--glass-blur[^)]*\)\)/);
  expect(tray).toMatch(/saturate\(var\(--glass-saturation[^)]*\)\)/);
  // 深浅模式共用托盘色变量，顶部柔光独立于底色。
  expect(tray).toMatch(/var\(--meowv-os-dock-surface\)/);
  expect(tray).toMatch(/inset 0 1px 0 rgb\(240 246 255/);
});

it('布局尺寸仍由变量驱动，毛玻璃优化不改变排布', () => {
  expect(tray).toMatch(/gap:\s*var\(--dock-item-gap\)/);
  expect(tray).toMatch(/padding:\s*var\(--dock-tray-padding\)/);
  expect(tray).toMatch(/border-radius:\s*var\(--dock-tray-radius\)/);
  const button = rule('.window-dock-button');
  expect(button).toMatch(/width:\s*calc\(var\(--dock-button-size\)/);
  expect(button).toMatch(/height:\s*var\(--dock-button-size\)/);
});

it('拖入态用主题色内发光提示，保留毛玻璃本体', () => {
  expect(dropTarget).toMatch(/background-color:\s*color-mix\(in srgb, var\(--accent\)/);
  expect(dropTarget).toMatch(/inset 0 0 0 1px color-mix\(in srgb, var\(--accent\)/);
});

it('新增的悬停与选中过渡在减少动效偏好下全部关闭', () => {
  for (const selector of [
    '.window-dock-tray',
    '.window-dock-button',
    '.window-dock-icon',
    '.window-dock-running',
  ]) {
    expect(reducedMotion).toContain(selector);
  }
  expect(reducedMotion).toMatch(/transition:\s*none/);
});
