import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { resolveIcon } from '@/shared/site-icons/icons';
import AppIcon from './AppIcon.vue';
import StudioIcon from './StudioIcon.vue';
import { categoryIcon, weatherIcon } from './maps';
import { APP_ICON_NAMES, appIconSources } from './registry/apps';

describe('built-in icons', () => {
  it('gives every shipped app icon its own primary asset', () => {
    const sources = APP_ICON_NAMES.map((name) => appIconSources(name).src);
    expect(sources.every(Boolean)).toBe(true);
    expect(new Set(sources).size).toBe(APP_ICON_NAMES.length);
  });

  it('pairs every icon with its 2x asset', () => {
    for (const name of APP_ICON_NAMES) {
      const sources = appIconSources(name);
      expect(sources.srcset, name).toContain('1x');
      expect(sources.srcset, name).toContain('2x');
    }
  });

  it('renders an app image and drops the native candidate on load failure', async () => {
    const sources = appIconSources('settings');
    const wrapper = mount(AppIcon, { props: { name: 'settings', size: 60 } });
    expect(wrapper.get('img').attributes('src')).toBe(sources.src);
    await wrapper.get('img').trigger('error');
    expect(wrapper.get('img').attributes('src')).toBe(sources.fallback);
    expect(wrapper.get('img').attributes('srcset')).toBeUndefined();
  });

  it('renders legacy line names with the shared small-icon defaults', () => {
    const wrapper = mount(StudioIcon, { props: { name: 'gear', size: 16 } });
    expect(wrapper.get('svg').attributes()).toMatchObject({
      width: '16',
      height: '16',
      stroke: 'currentColor',
      'stroke-width': '1.75',
      'aria-hidden': 'true',
    });
  });

  it('uses backend category icons and falls back by category name', () => {
    expect(categoryIcon('Video')).toBe('film');
    expect(categoryIcon('cloud storage', 'hard-drive')).toBe('hard-drive');
    expect(categoryIcon('Open Source', 'github')).toBe('github');
    expect(categoryIcon('Frontend', 'brush')).toBe('brush');
    expect(categoryIcon('Lifestyle', 'bell')).toBe('bell');
    expect(categoryIcon('Unknown Category')).toBe('globe');
    expect(categoryIcon('Video', 'tv')).toBe('tv');
    expect(categoryIcon('Video', '🎬')).toBe('film');
  });

  it('maps legacy weather emoji and current icon names', () => {
    expect(weatherIcon('☀️')).toBe('clear-day');
    expect(weatherIcon('❄️')).toBe('snow');
    expect(weatherIcon('clear-day')).toBe('clear-day');
    expect(weatherIcon('', '雷暴')).toBe('thunderstorm');
    expect(weatherIcon(undefined, 'Light rain')).toBe('rain');
    expect(weatherIcon(undefined, 'Freezing rain')).toBe('sleet');
    expect(weatherIcon('cloud')).toBe('cloudy');
  });
});

describe('resolveIcon', () => {
  it.each([
    ['globe', 'explore'],
    ['🌍', 'explore'],
    ['⚙️', 'settings'],
    ['🐙', 'github'],
    ['unknown-icon', 'default'],
  ])('reads %s from an existing app layout', (icon, expected) => {
    expect(resolveIcon({ type: 'app', title: 'App', icon })).toMatchObject({
      kind: 'icon',
      icon: expected,
    });
  });

  it('keeps the emoji a user picked for their own link', () => {
    expect(
      resolveIcon({
        type: 'link',
        title: 'Site',
        url: 'https://example.com',
        icon: '🚀',
      }),
    ).toMatchObject({ kind: 'glyph', text: '🚀' });
  });
});
