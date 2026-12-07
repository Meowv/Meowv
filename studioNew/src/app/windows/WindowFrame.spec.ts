import { mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, expect, it } from 'vitest';
import WindowFrame from './WindowFrame.vue';

let wrapper: VueWrapper | undefined;

afterEach(() => {
  wrapper?.unmount();
  wrapper = undefined;
});

function open(contentSized = false) {
  wrapper = mount(WindowFrame, {
    props: {
      title: 'Login',
      closeLabel: 'Close',
      fullscreenLabel: 'Fullscreen',
      rect: { x: 448, y: 225, width: 384, height: 400 },
      fullscreen: false,
      z: 101,
      viewport: { width: 1280, height: 850 },
      contentSized,
    },
    slots: { default: '<form>Content</form>' },
  });
  return wrapper;
}

it('lets content determine dialog height within the available centred rectangle', () => {
  const frame = open(true);
  expect(frame.attributes('style')).toContain('height: auto');
  expect(frame.attributes('style')).toContain('max-height: 400px');
  expect(frame.attributes('style')).toContain('top: 425px');
  expect(frame.attributes('style')).toMatch(/translate: 0(?:px)? -50%/);
  expect(frame.find('form').element.parentElement?.classList.contains('overflow-y-auto')).toBe(
    true,
  );
});

it('uses the provided rectangle for fixed-size windows', () => {
  const frame = open();
  expect(frame.attributes('style')).toContain('height: 400px');
  expect(frame.attributes('style')).toContain('top: 225px');
  expect(frame.attributes('style')).not.toContain('max-height');
  expect(frame.attributes('style')).not.toContain('translate');
  expect(frame.find('form').element.parentElement?.classList.contains('overflow-hidden')).toBe(
    true,
  );
});

it('uses the full rectangle when entering fullscreen', async () => {
  const frame = open(true);
  await frame.setProps({ fullscreen: true, rect: { x: 0, y: 0, width: 1280, height: 850 } });
  expect(frame.attributes('style')).toContain('height: 850px');
  expect(frame.attributes('style')).toContain('top: 0px');
  expect(frame.attributes('style')).not.toContain('max-height');
  expect(frame.attributes('style')).not.toContain('translate');
});

it('fills the whole viewport when fullscreen is flushed', async () => {
  const frame = open();
  await frame.setProps({
    fullscreen: true,
    flushFullscreen: true,
    minimizeLabel: 'Minimize',
    rect: { x: 0, y: 0, width: 1280, height: 850 },
  });
  expect(frame.attributes('style')).toContain('height: 100vh');
  expect(frame.attributes('style')).toContain('top: 0px');
  expect(frame.attributes('style')).not.toContain('calc(');
});
