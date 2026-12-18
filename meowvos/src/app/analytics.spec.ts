import { afterEach, it, expect, vi } from 'vitest';
import { initAnalytics } from './analytics';
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
it('starts one isolated page view by default in production', () => {
  vi.stubEnv('PROD', true);
  initAnalytics();
  initAnalytics();
  expect(document.querySelectorAll('iframe')).toHaveLength(1);
  const frame = document.querySelector('iframe')!;
  expect(frame.src).toMatch(/\/assets\/analytics.html$/);
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
  expect(frame.referrerPolicy).toBe('no-referrer');
  const send = vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(() => {});
  frame.dispatchEvent(new Event('load'));
  frame.dispatchEvent(new Event('load'));
  expect(send).toHaveBeenCalledExactlyOnceWith('page_view', '*');
});
it('skips development pages', () => {
  vi.stubEnv('PROD', false);
  initAnalytics();
  expect(document.querySelector('iframe')).toBeNull();
});
