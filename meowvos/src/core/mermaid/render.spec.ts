import { expect, it, vi } from 'vitest';
import { renderDiagram } from './render';
const mock = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn(async (_id: string, _code: string) => ({
    svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12 12"><script>alert(1)</script><a href="https://example.com"><text x="4" onclick="a()">ok</text></a></svg>',
  })),
}));
vi.mock('mermaid', () => ({ default: mock }));
it('serializes Markdown and editor work, enforces strict rendering and removes active SVG', async () => {
  const [a, b] = await Promise.all([
    renderDiagram('graph TD\nA-->B', { securityLevel: 'loose', theme: 'dark' }),
    renderDiagram('graph TD\nA-->C'),
  ]);
  expect(a).toEqual(b);
  expect(a).not.toMatch(/onclick|script|https:/i);
  expect(a).toContain('x="4"');
  expect(mock.initialize.mock.calls[0][0]).toMatchObject({
    securityLevel: 'strict',
    theme: 'dark',
  });
  expect(mock.render.mock.calls[0][0]).not.toEqual(mock.render.mock.calls[1][0]);
  expect(mock.render.mock.invocationCallOrder[0]).toBeLessThan(
    mock.initialize.mock.invocationCallOrder[1],
  );
});
it('removes its measuring container after a rendering failure', async () => {
  mock.render.mockRejectedValueOnce(new Error('invalid'));
  await expect(renderDiagram('graph TD')).rejects.toThrow('invalid');
  expect(document.querySelector('[data-mermaid-measure]')).toBeNull();
});
