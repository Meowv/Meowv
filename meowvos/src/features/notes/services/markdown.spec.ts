import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { compactNoteText, makeCanvasState, noteSummary, type NoteAttachment } from '@/domain/note';
import NotePreview from '../components/NotePreview.vue';
import { arrangeNotes } from '../runtime/canvasLayout';
import { renderNoteMarkdown } from './markdown';

const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

afterEach(() => {
  URL.createObjectURL = originalCreateObjectURL;
  URL.revokeObjectURL = originalRevokeObjectURL;
});

it('renders task status and safe links while excluding raw HTML and remote images', () => {
  const imageId = '00000000-0000-4000-8000-000000000001';
  const source =
    '- [x] 已完成\n- [ ] 待处理\n\n<script>alert(1)</script>\n\n[link](https://example.test)\n\n[unsafe](javascript:alert(1))\n\n![](https://example.test/image.png)\n\n![本地图片](attachment:' +
    imageId +
    ')';
  const host = document.createElement('div');
  host.innerHTML = renderNoteMarkdown(source, false);
  expect([...host.querySelectorAll('input')].map((item) => [item.disabled, item.checked])).toEqual([
    [true, true],
    [true, false],
  ]);
  expect(host.querySelector('a')?.rel).toBe('noopener noreferrer');
  expect(host.querySelector('script, img, a[href^="javascript:"]')).toBeNull();
  expect(host.querySelector(`[data-note-image="${imageId}"]`)).not.toBeNull();
  host.innerHTML = renderNoteMarkdown(source, true);
  expect(host.querySelector('a, img')).toBeNull();
  expect(host.querySelector(`[data-note-image="${imageId}"]`)).not.toBeNull();
});

it('shows compact attachment thumbnails without a preview button', async () => {
  const imageId = '00000000-0000-4000-8000-000000000001';
  const createObjectURL = vi.fn(() => 'blob:note-image');
  const revokeObjectURL = vi.fn();
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = revokeObjectURL;
  const attachment: NoteAttachment = {
    id: imageId,
    noteId: 'note',
    mimeType: 'image/png',
    size: 1,
    blob: new Blob(['image'], { type: 'image/png' }),
    createdAt: 0,
  };
  const wrapper = mount(NotePreview, {
    props: {
      content: `![本地图片](attachment:${imageId})`,
      compact: true,
      attachments: [attachment],
    },
  });
  await flushPromises();
  await vi.waitFor(() =>
    expect(wrapper.get('[data-note-image] img').attributes('src')).toBe('blob:note-image'),
  );
  expect(wrapper.find('[data-preview-image]').exists()).toBe(false);
  wrapper.unmount();
  expect(revokeObjectURL).toHaveBeenCalledWith('blob:note-image');
});

it('keeps Unicode titles intact and hides the heading from the preview without mutating source', () => {
  const source = '\n# 中文 👩‍💻 **计划**\n\n- [x] 一项';
  expect(noteSummary(source)).toEqual({ title: '中文 👩‍💻 计划', body: '- [x] 一项' });
  expect(compactNoteText(noteSummary(source).body)).toBe('☑ 一项');
  expect(noteSummary('# ' + '👩‍💻'.repeat(70)).title).toBe('👩‍💻'.repeat(55) + '…');
});

it('preserves pinned positions and sizes while arranging overlapping cards deterministically', () => {
  const pinned = { ...makeCanvasState('pinned', 0), pinned: true };
  const collapsed = { ...makeCanvasState('collapsed', 0), collapsed: true };
  const third = { ...makeCanvasState('third', 0), width: 365 };
  const arranged = arrangeNotes([pinned, collapsed, third], 645);
  expect(arranged[0]).toEqual(pinned);
  expect(arranged[1]).toMatchObject({
    collapsed: true,
    width: collapsed.width,
    height: collapsed.height,
  });
  expect(arranged[2]?.width).toBe(third.width);
  expect(arrangeNotes(arranged, 645)).toEqual(arranged);
});
