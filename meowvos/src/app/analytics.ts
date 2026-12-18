/** 生产页面只初始化一次，账号切换不重复上报。 */
export function initAnalytics(): void {
  if (!import.meta.env.PROD || document.getElementById('meowv-analytics')) return;
  const frame = document.createElement('iframe');
  frame.id = 'meowv-analytics';
  frame.hidden = true;
  frame.title = 'Google Analytics';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  frame.src = import.meta.env.BASE_URL + 'assets/analytics.html';
  frame.addEventListener('load', () => frame.contentWindow?.postMessage('page_view', '*'), {
    once: true,
  });
  document.body.append(frame);
}
