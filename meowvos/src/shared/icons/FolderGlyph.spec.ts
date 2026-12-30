import { readFileSync } from 'node:fs';
import { mount } from '@vue/test-utils';
import { expect, it } from 'vitest';
import FolderGlyph from './FolderGlyph.vue';

it('空文件夹图标用主题色阶渲染，并保留文件夹双片层次', () => {
  const wrapper = mount(FolderGlyph, { props: { size: 40 } });
  const svg = wrapper.get('svg');

  expect(svg.attributes('data-folder-glyph')).toBe('');
  expect(svg.attributes('width')).toBe('40px');
  expect(svg.attributes('height')).toBe('40px');

  const markup = wrapper.html();
  expect(markup).toContain('var(--accent)');
  expect(markup).toContain('color-mix(in srgb, var(--accent)');
  // 双渐变 + 前后片 + 内页仍保留，文件夹层次不丢失。
  expect(wrapper.findAll('linearGradient')).toHaveLength(2);
  expect(wrapper.findAll('rect')).toHaveLength(2);
});

it('多个实例的渐变 id 唯一，避免相互覆盖', () => {
  const first = mount(FolderGlyph);
  const second = mount(FolderGlyph);
  const firstId = first.get('linearGradient').attributes('id')!;
  const secondId = second.get('linearGradient').attributes('id')!;

  expect(firstId).not.toBe(secondId);
  expect(first.get('path').attributes('fill')).toBe(`url(#${firstId})`);
  expect(second.get('path').attributes('fill')).toBe(`url(#${secondId})`);
});

it('源文件仅空文件夹场景引入 FolderGlyph，不替换站点图标与封面网格', () => {
  const icon = readFileSync('src/features/desktop/items/DesktopIcon.vue', 'utf8');
  const dock = readFileSync('src/app/windows/WindowDock.vue', 'utf8');

  expect(icon).toMatch(/<FolderGlyph v-if="!previewLinks.length"/);
  expect(icon).not.toMatch(/<FolderGlyph v-else/);
  expect(dock).toMatch(/<FolderGlyph v-else size="72%" data-dock-empty-folder \/>/);
  expect(dock).toMatch(/<FolderPreviewIcon\s+v-for="item in entry.folderCover.items"/);
});
