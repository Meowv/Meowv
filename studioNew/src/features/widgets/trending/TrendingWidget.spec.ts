import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, studioApi } from '@/core/api'
import TrendingWidget from './TrendingWidget.vue'
import { clearToasts, toastItems } from '@/shared/composables/useToast'

const weibo = () => ({
  items: [{ title: 'Hot topic', url: 'https://s.weibo.com/weibo?q=hot', rank: 3, heat: 12000, tag: '热' }],
  updatedAt: Date.now(),
})

let wrapper: VueWrapper | undefined
function open() {
  wrapper = mount(TrendingWidget, {
    props: { size: 'medium', label: 'Feed', language: 'zh',
      t: (key, params) => params?.count ? `${key} ${params.count}` : key },
  })
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  clearToasts()
  vi.restoreAllMocks()
})

it('renders rank, tag and heat and rejects an unsafe destination', async () => {
  vi.spyOn(studioApi.trending, 'weibo').mockResolvedValue({
    items: [weibo().items[0]!, { title: 'Broken destination', url: 'javascript:alert(1)', rank: 5 }],
    updatedAt: Date.now(),
  })
  const view = open()
  await flushPromises()
  expect(view.text()).toMatch(/3Hot topic热1.2万/)
  const rows = view.findAll('[title="Hot topic"], [title="Broken destination"]')
  expect(rows[0]!.attributes('href')).toBe('https://s.weibo.com/weibo?q=hot')
  expect(rows[0]!.attributes('target')).toBe('_blank')
  expect(rows[0]!.attributes('rel')).toBe('noopener noreferrer')
  // 不安全的目标不渲染 href：没有点击处理器，也不会中键跳转。
  expect(rows[1]!.attributes('href')).toBeUndefined()
  expect(rows[1]!.attributes('aria-disabled')).toBe('true')
})

it('keeps the last feed during an outage and heals on reconnect', async () => {
  const lookup = vi.spyOn(studioApi.trending, 'weibo').mockResolvedValueOnce(weibo())
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValueOnce(weibo())
  const view = open()
  await flushPromises()
  await view.get('[aria-label="widget.trending.refresh"]').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Hot topic')
  window.dispatchEvent(new Event('online'))
  await flushPromises()
  expect(lookup).toHaveBeenCalledTimes(3)
  expect(toastItems.value).toHaveLength(0)
})

it('reports a manual refresh that fails without a cached feed', async () => {
  vi.spyOn(studioApi.trending, 'weibo').mockRejectedValue(new ApiError('offline', 0))
  const view = open()
  await flushPromises()
  await view.get('[aria-label="widget.trending.refresh"]').trigger('click')
  await flushPromises()
  expect(toastItems.value.map(({ message }) => message)).toEqual(['Feed · widget.trending.loadFailed'])
})

it('renders a valid empty feed and retries to a populated feed', async () => {
  vi.spyOn(studioApi.trending, 'weibo').mockResolvedValueOnce({ ...weibo(), items: [] })
    .mockResolvedValueOnce(weibo())
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('widget.trending.noRows')
  expect(view.text()).not.toContain('Hot topic')
  await view.get('[aria-label="widget.trending.refresh"]').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('Hot topic')
})

it('renders preview data without calling the API', async () => {
  const lookup = vi.spyOn(studioApi.trending, 'weibo')
  wrapper = mount(TrendingWidget, {
    props: {
      size: 'medium', label: 'Feed', language: 'zh',
      previewData: weibo(),
      t: (key) => key,
    },
  })
  await flushPromises()
  expect(wrapper.text()).toContain('Hot topic')
  expect(lookup).not.toHaveBeenCalled()
})
