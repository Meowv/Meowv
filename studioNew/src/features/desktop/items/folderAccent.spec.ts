import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const sources = import.meta.glob<string>(
  [
    '/src/features/desktop/items/DesktopFolderModal.vue',
    '/src/features/desktop/items/DesktopIcon.vue',
  ],
  { eager: true, query: '?raw', import: 'default' },
);
const modal = sources['/src/features/desktop/items/DesktopFolderModal.vue']!.replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);
const icon = sources['/src/features/desktop/items/DesktopIcon.vue']!.replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

it('文件夹滚动条用主题色混色替代纯白', () => {
  expect(readFileSync('src/shared/styles/tokens.css', 'utf8')).toMatch(/--studio-scrollbar-thumb:\s*color-mix\(in srgb, var\(--studio-accent\)/);
  expect(modal).toMatch(
    /\.folder-scrollbar::before\s*\{\s*background:\s*var\(--studio-scrollbar-track\)/,
  );
  expect(modal).toMatch(
    /\.folder-scrollbar-thumb::before\s*\{\s*background:\s*var\(--studio-scrollbar-thumb\)/,
  );
  expect(modal).toMatch(
    /\.folder-scrollbar-thumb:hover::before,\s*\.folder-scrollbar-thumb:active::before\s*\{\s*background:\s*var\(--studio-accent\)/,
  );
});

it('添加按钮的焦点与悬停底色跟随主题色', () => {
  expect(modal).toMatch(
    /\.folder-add-button:focus-visible\s*\{\s*background:\s*var\(--studio-focus\)/,
  );
  expect(modal).toMatch(
    /\.group:hover \.folder-add-tile\s*\{\s*background:\s*var\(--studio-selected\)/,
  );
  // 键盘焦点仍用背景反馈，不引入描边或光环。
  expect(modal).toMatch(
    /\[data-folder-add\]\[data-pointer-focus\]:focus-visible\s*\{\s*outline-style:\s*none/,
  );
});

it('文件夹内拖放目标高亮跟随主题色', () => {
  expect(icon).toMatch(
    /\.group\[data-folder-drop-target\] \.folder-icon-tile\.folder-icon-drop-target\s*\{\s*background-color:\s*color-mix\(in srgb, var\(--accent\) 28%/,
  );
  expect(icon).toMatch(
    /\.folder-icon-drop-target-soft\s*\{\s*background-color:\s*color-mix\(in srgb, var\(--accent\) 22%/,
  );
  expect(icon).not.toMatch(/'\s*bg-white\/10\s*'/);
});

it('forced-colors 模式下滚动条仍使用系统色兜底', () => {
  expect(modal).toMatch(/@media \(forced-colors: active\)/);
  expect(modal).toMatch(/\.folder-scrollbar::before\s*\{\s*background:\s*Canvas;/);
  expect(modal).toMatch(
    /\.folder-scrollbar-thumb::before,\s*\.folder-scrollbar-thumb:hover::before,\s*\.folder-scrollbar-thumb:active::before\s*\{\s*background:\s*CanvasText;/,
  );
});
