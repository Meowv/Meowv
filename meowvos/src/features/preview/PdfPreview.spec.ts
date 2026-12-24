import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import PdfPreview from './PdfPreview.vue';
it('exposes only a user-activated PDF blob and releases it when switching files', async () => {
  const createObjectURL = vi.fn(() => 'blob:doc');
  const revokeObjectURL = vi.fn();
  vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
  try {
    const view = mount(PdfPreview, { props: { file: new File(['sample'], 'x.pdf') } });
    await view.vm.$nextTick();
    expect(view.get('a').attributes()).toMatchObject({
      target: '_blank',
      rel: 'noopener noreferrer',
      href: 'blob:doc',
    });
    expect(createObjectURL).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'application/pdf' }),
    );
    view.unmount();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:doc');
  } finally {
    vi.unstubAllGlobals();
  }
});
