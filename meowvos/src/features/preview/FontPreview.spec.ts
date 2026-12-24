// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import FontPreview from './FontPreview.vue';

const original = Object.getOwnPropertyDescriptor(document, 'fonts');
afterEach(() => {
  vi.unstubAllGlobals();
  if (original) Object.defineProperty(document, 'fonts', original);
  else Reflect.deleteProperty(document, 'fonts');
});

function open() {
  const fonts = new Set();
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts });
  let resolve!: (face: FontFace) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<FontFace>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  const loading = { promise, resolve, reject };
  vi.stubGlobal(
    'FontFace',
    class {
      load() {
        return loading.promise;
      }
    },
  );
  const file = new File(['data'], 'test.ttf');
  const view = mount(FontPreview, { props: { file } });
  return { fonts, loading, view };
}

it('registers only a decoded face and removes it on close', async () => {
  const { fonts, loading, view } = open();
  const face = {} as FontFace;
  expect(view.emitted('ready')).toBeUndefined();
  loading.resolve(face);
  await flushPromises();
  expect(fonts.has(face)).toBe(true);
  expect(view.emitted('ready')).toHaveLength(1);
  await view.get('input[type=text]').setValue('<sample>');
  expect(view.get('.sample').text()).toBe('<sample>');
  await view.get('button').trigger('click');
  expect(view.get('.sample').text()).toBe('Aa Bb 123');
  view.unmount();
  expect(fonts.size).toBe(0);
});
it('ignores a late decode after switching files', async () => {
  const { fonts, loading, view } = open();
  await flushPromises();
  view.unmount();
  loading.resolve({} as FontFace);
  await flushPromises();
  expect(fonts.size).toBe(0);
  expect(view.emitted('ready')).toBeUndefined();
});
it('reports invalid fonts without marking them ready', async () => {
  const { fonts, loading, view } = open();
  await flushPromises();
  loading.reject(new Error());
  await flushPromises();
  expect(view.emitted('failed')).toHaveLength(1);
  expect(view.emitted('ready')).toBeUndefined();
  expect(fonts.size).toBe(0);
  view.unmount();
});
