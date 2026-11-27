import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, studioApi } from '@/core/api'
import type { TrendingKind } from '@/core/api/types'
import TrendingWidget from './TrendingWidget.vue'

const github = () => ({
  items: [{
    title: 'owner/project', url: 'https://github.com/owner/project',
    description: 'Repository description', language: 'Python', stars: 1200, gainedStars: 80,
  }],
  updatedAt: Date.now(),
  period: 'weekly' as const,
})

let wrapper: VueWrapper | undefined
function open(kind: TrendingKind = 'githubTrending') {
  wrapper = mount(TrendingWidget, {
    props: { kind, size: 'medium', icon: '★', label: 'Feed', language: 'en',
      t: (key, params) => params?.count ? `${key} ${params.count}` : key },
  })
  return wrapper
}

afterEach(() => {
  wrapper?.unmount()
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
  const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null)
  const view = open('weiboHot')
  await flushPromises()
  expect(view.text()).toMatch(/3Hot topic热12K/)
  await view.get('[title="Hot topic"]').trigger('click')
  await view.get('[title="Broken destination"]').trigger('click')
  expect(windowOpen).toHaveBeenCalledExactlyOnceWith('https://s.weibo.com/weibo?q=hot', '_blank', 'noopener,noreferrer')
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
  expect(view.text()).toContain('widget.trending.stale')
  expect(view.text()).toContain('owner/project')
  window.dispatchEvent(new Event('online'))
  await flushPromises()
  expect(view.text()).not.toContain('widget.trending.stale')
  await view.setProps({ config: { widgetType: 'githubTrending', language: 'rust', since: 'monthly' } })
  await flushPromises()
  expect(lookup).toHaveBeenLastCalledWith({ language: 'rust', since: 'monthly' }, expect.any(AbortSignal))
  expect(view.text()).toContain('widget.trending.unavailable')
  expect(view.text()).not.toContain('owner/project')
})

it('renders a valid empty feed and retries to a populated feed', async () => {
  vi.spyOn(studioApi.trending, 'github').mockResolvedValueOnce({ ...github(), items: [] })
    .mockResolvedValueOnce(github())
  const view = open()
  await flushPromises()
  expect(view.text()).toContain('widget.empty')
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
  const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null)
  const view = open('bilibiliHot')
  await flushPromises()
  expect(lookup).toHaveBeenCalledWith('bilibili', expect.any(AbortSignal))
  expect(view.get('img').attributes('src')).toBe('https://i0.hdslb.com/example.jpg')
  expect(view.text()).toContain('Video creator')
  expect(view.text()).toContain('widget.trending.views 12K')
  expect(view.text()).toContain('2:05')
  await view.get('[title="Popular video"]').trigger('click')
  expect(windowOpen).toHaveBeenCalledWith('https://www.bilibili.com/video/BV1xx411c7mD', '_blank', 'noopener,noreferrer')
})

it('shows Xiaohongshu source failure and retries to the ranked topics', async () => {
  const lookup = vi.spyOn(studioApi.trending, 'list').mockRejectedValueOnce(new ApiError('upstream', 502))
    .mockResolvedValueOnce({
      items: [{ title: 'Rednote topic', url: 'https://www.xiaohongshu.com/search_result?keyword=Rednote',
        score: '120w', rank: 8, tag: '新' }],
      updatedAt: Date.now(),
    })
  const view = open('xiaohongshuHot')
  await flushPromises()
  expect(view.get('[role=status]').text()).toBe('widget.trending.unavailable')
  await view.findAll('button').find(button => button.text() === 'common.retry')!.trigger('click')
  await flushPromises()
  expect(lookup).toHaveBeenLastCalledWith('xiaohongshu', expect.any(AbortSignal))
  expect(view.get('[title="Rednote topic"]').text()).toMatch(/8.*Rednote topic.*新.*120w/)
})

it('preserves BBC feed branding, attribution and the article link', async () => {
  vi.spyOn(studioApi.trending, 'list').mockResolvedValue({
    items: [{ title: 'Official headline', description: 'Story summary', url: 'https://www.bbc.co.uk/news/articles/example' }],
    updatedAt: Date.now(),
    feedImageUrl: 'https://news.bbcimg.co.uk/nol/shared/img/bbc_news_120x60.gif',
  })
  const windowOpen = vi.spyOn(window, 'open').mockReturnValue(null)
  const view = open('bbcNews')
  await flushPromises()
  expect(view.get('a').text()).toBe('BBC News')
  expect(view.get('a').attributes('href')).toBe('https://www.bbc.com/news')
  expect(view.get('a img').attributes('src')).toMatch(/^https:\/\/news.bbcimg.co.uk\//)
  expect(view.text()).toContain('Story summary')
  await view.get('[title="Official headline"]').trigger('click')
  expect(windowOpen).toHaveBeenCalledWith('https://www.bbc.co.uk/news/articles/example', '_blank', 'noopener,noreferrer')
})
