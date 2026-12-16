import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { initAnalytics } from './analytics'

describe('analytics', () => {
  const appendChild = vi.spyOn(document.head, 'appendChild')

  beforeEach(() => {
    vi.stubEnv('PROD', true)
    delete window.gtag
    delete window.dataLayer
    appendChild.mockClear()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('只在生产环境注入一次标签脚本并上报页面', () => {
    initAnalytics()
    initAnalytics()

    expect(appendChild).toHaveBeenCalledTimes(1)
    const script = appendChild.mock.calls[0][0] as HTMLScriptElement
    expect(script.async).toBe(true)
    expect(script.src).toBe('https://www.googletagmanager.com/gtag/js?id=G-EPJQW4WXS0')
    expect(window.dataLayer).toEqual([
      ['js', expect.any(Date)],
      ['config', 'G-EPJQW4WXS0', { send_page_view: true }],
    ])
  })

  it('开发环境不加载统计', () => {
    vi.stubEnv('PROD', false)
    initAnalytics()

    expect(appendChild).not.toHaveBeenCalled()
    expect(window.gtag).toBeUndefined()
  })
})
