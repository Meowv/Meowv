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
  expect(frame.hasAttribute('src')).toBe(false);
  expect(frame.srcdoc).toContain('send_page_view: true');
  expect(frame.srcdoc).toContain(JSON.stringify(location.origin + '/'));
  expect(frame.getAttribute('sandbox')).toBe('allow-scripts');
  expect(frame.referrerPolicy).toBe('no-referrer');
});
it('skips development pages', () => {
  vi.stubEnv('PROD', false);
  initAnalytics();
  expect(document.querySelector('iframe')).toBeNull();
});
