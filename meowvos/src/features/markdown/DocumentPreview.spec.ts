import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import DocumentPreview from './DocumentPreview.vue';
import { renderMarkdown } from './services/markdown';

it('bounds the pure reading column and wraps tables only in the live preview', async () => {
  const text = '# 正文\n\n|列 A|列 B|\n|---|---|\n|一|二|\n\n```txt\nkeep spaces\n```';
  const view = mount(DocumentPreview, { props: { text } });
  try {
    const body = view.get('.preview-content');
    await vi.waitFor(() => expect(body.find('table').exists()).toBe(true));
    expect(view.get('article').classes()).not.toContain('reading');
    expect(body.get('.preview-table table td').text()).toBe('一');
    expect(body.get('pre code').text()).toContain('keep spaces');
    expect(renderMarkdown(text)).not.toContain('preview-table');
    await view.setProps({ reading: true });
    expect(view.get('article').classes()).toContain('reading');
    expect(view.get('article').element.tabIndex).toBe(0);
    expect(body.findAll('.preview-table')).toHaveLength(1);
  } finally {
    view.unmount();
  }
});
