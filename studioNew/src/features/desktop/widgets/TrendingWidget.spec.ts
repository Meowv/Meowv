import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, expect, it, vi } from 'vitest'
import { ApiError, studioApi } from '@/core/api'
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
function open(kind: 'githubTrending' | 'weiboHot' = 'githubTrending') {
  wrapper = mount(TrendingWidget, {
    props: { kind, size: 'medium', icon: '★', label: 'Feed', language: 'en', t: (key) => key },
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
