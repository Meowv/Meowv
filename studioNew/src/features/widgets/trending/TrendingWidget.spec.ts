import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, studioApi } from '@/core/api'
import type { TrendingKind } from './types'
import TrendingWidget from './TrendingWidget.vue'
import { clearToasts, toastItems } from '@/shared/composables/useToast'

const github = () => ({
  items: [{
    title: 'owner/project', url: 'https://github.com/owner/project',
    description: 'Repository description', language: 'Python', stars: 1200, gainedStars: 80,
  }],
  updatedAt: Date.now(),
  period: 'weekly' as const,
})

let wrapper: VueWrapper | undefined
function open(kind: TrendingKind = 'githubTrending', language = 'en') {
  wrapper = mount(TrendingWidget, {
    props: { kind, size: 'medium', icon: '★', label: 'Feed', language,
      t: (key, params) => params?.count ? `${key} ${params.count}` : key },
  })
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
  clearToasts()
  vi.restoreAllMocks()
})

it('shows the actual GitHub fallback period and opens the matching source', async () => {
  vi.spyOn(studioApi.trending, 'github').mockResolvedValue(github())
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('Repository description')
  expect(view.text()).toContain('Python')
  expect(view.text()).toContain('1.2K')
  expect(view.text()).toContain('+80')
  expect(view.text()).toContain('widget.trending.weekly')
  await view.get('[aria-label="widget.trending.openSource"]').trigger('click')
  expect(view.emitted('open-source')).toEqual([['https://github.com/trending?since=weekly']])
})

it('preserves the Weibo rank and heat and rejects an unsafe destination', async () => {
  vi.spyOn(studioApi.trending, 'weibo').mockResolvedValue({
    items: [{ title: 'Hot topic', url: 'https://s.weibo.com/weibo?q=hot', rank: 3, heat: 12000, tag: '热' },
      { title: 'Broken destination', url: 'javascript:alert(1)', rank: 5 }],
    updatedAt: Date.now(),
  })
  const view = open('weiboHot', 'zh')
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

it('keeps the last matching feed during an outage, heals on reconnect and clears it for new filters', async () => {
  const lookup = vi.spyOn(studioApi.trending, 'github').mockResolvedValueOnce(github())
    .mockRejectedValueOnce(new ApiError('offline', 0))
    .mockResolvedValueOnce(github())
    .mockRejectedValue(new ApiError('offline', 0))
  const view = open()
  await flushPromises()
  await view.get('[aria-label="widget.trending.refresh"]').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('owner/project')
  window.dispatchEvent(new Event('online'))
  await flushPromises()
  await view.setProps({ config: { widgetType: 'githubTrending', language: 'rust', since: 'monthly' } })
  await flushPromises()
  expect(lookup).toHaveBeenLastCalledWith({ language: 'rust', since: 'monthly' }, expect.any(AbortSignal))
  expect(view.text()).toContain('widget.trending.loadFailed')
  expect(toastItems.value).toHaveLength(0)
  await view.get('[aria-label="widget.trending.refresh"]').trigger('click')
  await flushPromises()
  expect(toastItems.value.map(({ message }) => message)).toEqual(['Feed · widget.trending.loadFailed'])
  expect(view.text()).not.toContain('owner/project')
})

it('renders a valid empty feed and retries to a populated feed', async () => {
  vi.spyOn(studioApi.trending, 'github').mockResolvedValueOnce({ ...github(), items: [] })
    .mockResolvedValueOnce(github())
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('widget.trending.noRows')
  expect(view.text()).not.toContain('owner/project')
  await view.get('[aria-label="widget.trending.refresh"]').trigger('click')
  await flushPromises()
  expect(view.text()).toContain('owner/project')
})

it('renders a video cover, creator, plays and duration and opens the video', async () => {
  const lookup = vi.spyOn(studioApi.trending, 'list').mockResolvedValue({
    items: [{ title: 'Popular video', url: 'https://www.bilibili.com/video/BV1xx411c7mD',
      coverUrl: 'https://i0.hdslb.com/example.jpg', creator: 'Video creator', views: 12000, durationSeconds: 125 }],
    updatedAt: Date.now(),
  })
  const view = open('bilibiliHot', 'zh')
  await flushPromises()
  expect(lookup).toHaveBeenCalledWith('bilibili', expect.any(AbortSignal))
  expect(view.get('img').attributes('src')).toBe('https://i0.hdslb.com/example.jpg')
  expect(view.text()).toContain('Video creator')
  expect(view.text()).toContain('widget.trending.views 1.2万')
  expect(view.text()).toContain('2:05')
  expect(view.get('[title="Popular video"]').attributes('href')).toBe('https://www.bilibili.com/video/BV1xx411c7mD')
})
