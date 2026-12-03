import { describe, expect, it } from 'vitest';
import { GLYPHS } from './glyphs';
import { categoryIcon, weatherIcon, widgetIcon } from './maps';
import { tintOf } from './palette';
import type { IconName } from './types';
import { resolveIcon } from '@/shared/site-icons/icons';

const NAMES = Object.keys(GLYPHS) as IconName[];

describe('built-in icon set', () => {
  it('gives every icon a tint and a glyph', () => {
    for (const name of NAMES) {
      expect(tintOf(name).top, name).toMatch(/^#[0-9a-f]{6}$/i);
      expect(tintOf(name).bottom, name).toMatch(/^#[0-9a-f]{6}$/i);
    }
    // 齿轮由 GearGlyph 绘制，glyph 表里留空是预期行为
    for (const name of NAMES.filter((item) => item !== 'gear')) {
      expect(GLYPHS[name].length, name).toBeGreaterThan(0);
    }
  });

  it('maps every widget type to an existing icon', () => {
    expect(widgetIcon('weather')).toBe('sun-cloud');
    expect(widgetIcon('githubTrending')).toBe('github');
    expect(Object.prototype.hasOwnProperty.call(GLYPHS, widgetIcon('stickyNote'))).toBe(true);
  });

  it('maps preset categories by name, not by emoji', () => {
    expect(categoryIcon('Video')).toBe('film');
    expect(categoryIcon('cloud storage')).toBe('hard-drive');
    expect(categoryIcon('Open Source')).toBe('github');
    // 🎨 同时用于 Design 与 Creative，按名字才能区分语义
    expect(categoryIcon('Design')).toBe('palette');
    expect(categoryIcon('Creative')).toBe('palette');
    expect(categoryIcon('Unknown Category')).toBe('globe')
    // 后端数据已改为图标名时以数据为准
    expect(categoryIcon('Video', 'tv')).toBe('tv')
    // 线上运行文件仍是 Emoji 时按分类名回退
    expect(categoryIcon('Video', '🎬')).toBe('film');
  });

  it('maps backend weather emoji and preview icon names', () => {
    expect(weatherIcon('☀️')).toBe('clear-day');
    expect(weatherIcon('❄️')).toBe('snow');
    expect(weatherIcon('clear-day')).toBe('clear-day');
    expect(weatherIcon('', '雷暴')).toBe('thunderstorm');
    expect(weatherIcon(undefined, 'Light rain')).toBe('rain');
  });
});

describe('resolveIcon', () => {
  it('renders built-in apps as icons, never as emoji', () => {
    const resolved = resolveIcon({ type: 'app', title: 'Explore', icon: 'globe' });
    expect(resolved.kind).toBe('icon');
    expect(resolved.icon).toBe('globe');
  });

  it('keeps the emoji a user picked for their own link', () => {
    const resolved = resolveIcon({
      type: 'link',
      title: 'Site',
      url: 'https://example.com',
      icon: '🚀',
    });
    expect(resolved.kind).toBe('glyph');
    expect(resolved.text).toBe('🚀');
  });

  it('migrates legacy emoji app icons from saved layouts', () => {
    const resolved = resolveIcon({ type: 'app', title: 'Explore', icon: '🌍' });
    expect(resolved.kind).toBe('icon');
    expect(resolved.icon).toBe('globe');
  });
});
