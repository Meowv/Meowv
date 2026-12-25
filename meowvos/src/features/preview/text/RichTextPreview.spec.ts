import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import RichTextPreview from './RichTextPreview.vue';

it('renders Markdown locally without creating active content or loading images', async () => {
  const wrapper = mount(RichTextPreview, {
    props: {
      format: 'markdown',
      text: '# Title\n\n![pixel](https://example.org/x) [link](https://example.org) <img src=x> <script>1</script>',
    },
  });
  await vi.waitFor(() => expect(wrapper.find('h1').text()).toBe('Title'));
  expect(wrapper.find('img,a,script').exists()).toBe(false);
  wrapper.unmount();
});
it('highlights code as inert text', async () => {
  const text = 'const name = "<img src=x>"';
  const wrapper = mount(RichTextPreview, { props: { format: 'javascript', text } });
  await vi.waitFor(() => expect(wrapper.find('.hljs-keyword').text()).toBe('const'));
  expect(wrapper.get('pre').text()).toBe(text);
  expect(wrapper.find('img').exists()).toBe(false);
  wrapper.unmount();
});
it('falls back to source for prohibited Mermaid markup', async () => {
  const text = 'graph TD\nclick A "https://example.org"';
  const wrapper = mount(RichTextPreview, { props: { format: 'mermaid', text } });
  await vi.waitFor(() => expect(wrapper.find('pre').text()).toBe(text));
  expect(wrapper.find('svg,a').exists()).toBe(false);
  wrapper.unmount();
});
it('indexes Markdown headings and highlights fenced code without activating markup', async () => {
  const view = mount(RichTextPreview, {
    props: { format: 'markdown', text: '# Intro\n## Code\n\n~~~js\nconst n = "<img>";\n~~~' },
  });
  await vi.waitFor(() => expect(view.get('.hljs-keyword').text()).toBe('const'));
  expect(view.findAll('option').map((o) => o.text())).toEqual(['目录', 'Intro', 'Code']);
  expect(view.find('img').exists()).toBe(false);
  view.unmount();
});
