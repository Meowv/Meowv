type Gtag = (
  command: 'config' | 'event' | 'js' | 'set',
  target: string | Date,
  params?: Record<string, unknown>,
) => void

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: Gtag
  }
}

const MEASUREMENT_ID = 'G-EPJQW4WXS0'

/** 只在生产构建加载一次 Google 标签，并上报当前页面。 */
export function initAnalytics(): void {
  if (!import.meta.env.PROD || window.gtag) return

  window.dataLayer ??= []
  window.gtag = (...args: Parameters<Gtag>) => {
    window.dataLayer!.push(args)
  }
  window.gtag('js', new Date())
  window.gtag('config', MEASUREMENT_ID, { send_page_view: true })

  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`
  document.head.appendChild(script)
}
