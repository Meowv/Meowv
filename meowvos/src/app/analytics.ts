/** 生产页面只初始化一次，账号切换不重复上报。 */
export function initAnalytics(): void {
  if (!import.meta.env.PROD || document.getElementById('meowv-analytics')) return;
  const frame = document.createElement('iframe');
  frame.id = 'meowv-analytics';
  frame.hidden = true;
  frame.title = 'Google Analytics';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  // 仅使用固定模板和浏览器规范化的站点来源，不传入路径、查询参数或桌面数据。
  frame.srcdoc = `<!doctype html>
    <meta name="referrer" content="no-referrer">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' https://www.googletagmanager.com; connect-src https://*.google-analytics.com; img-src https://*.google-analytics.com; base-uri 'none'; form-action 'none'">
    <title>Meowv OS</title>
    <script>
      const id = 'G-EPJQW4WXS0';
      window.dataLayer = [];
      function gtag() { window.dataLayer.push(arguments); }
      gtag('js', new Date());
      gtag('config', id, {
        page_location: ${JSON.stringify(location.origin + '/')},
        page_title: 'Meowv OS',
        page_referrer: '',
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        send_page_view: true
      });
      const script = document.createElement('script');
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
      document.head.append(script);
    </script>`;
  document.body.append(frame);
}
