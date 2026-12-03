import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { resolveFaviconUrl } from '@/shared/site-icons/faviconCache'
import type { DesktopItem } from '@/domain/desktop'
import DesktopIcon from './DesktopIcon.vue'

vi.mock('@/shared/site-icons/faviconCache', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/site-icons/faviconCache')>()),
  invalidateFavicon: vi.fn(async () => {}),
  resolveFaviconUrl: vi.fn(),
}))

const base = '/api/studio/favicon?size=64'
const NativeURL = URL
let wrapper: VueWrapper | undefined
let enterViewport: () => void

function link(id: string, icon?: string): DesktopItem {
  return { id, type: 'link', title: id, url: `https://${id}.example.test`, icon }
}

function open(children: DesktopItem[]) {
  wrapper = mount(DesktopIcon, {
    props: {
      item: { id: 'folder', type: 'folder', title: '视频', children },
      faviconBaseUrl: base,
    },
    global: { plugins: [createPinia()] },
  })
  return wrapper
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('URL', class extends NativeURL { static revokeObjectURL = vi.fn() })
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) {
      enterViewport = () => callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
    }
    observe() {}
    disconnect() {}
  })
  vi.mocked(resolveFaviconUrl).mockResolvedValue('blob:icon')
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.unstubAllGlobals()
})

it('loads favicon previews when the folder enters the viewport and caps them at nine', async () => {
  const children = Array.from({ length: 10 }, (_, i) => link(`site-${i}`))
  const icon = open(children)
  await flushPromises()
  expect(resolveFaviconUrl).not.toHaveBeenCalled()

  enterViewport()
  await flushPromises()
  expect(icon.findAll('img')).toHaveLength(9)
  expect(vi.mocked(resolveFaviconUrl).mock.calls.map(([, key]) => key)).toEqual(
    children.slice(0, 9).map((child) => `64:${child.url}`),
  )
})

it('adapts the preview grid and span to a sized folder', async () => {
  const children = Array.from({ length: 12 }, (_, i) => link(`site-${i}`))
  const icon = open(children)
  await icon.setProps({
    item: { id: 'folder', type: 'folder', title: '视频', children, widgetSize: 'portrait' },
  })
  enterViewport()
  await flushPromises()

  // 2×3 → 2 列 3 行，最多 6 个预览，且铺满网格占位。
  expect(icon.findAll('img')).toHaveLength(6)
  expect(icon.get('.folder-icon-grid').attributes('style')).toContain('--folder-cols: 2')
  expect(icon.get('.folder-icon-grid').attributes('style')).toContain('--folder-rows: 3')
  expect(icon.get('.desktop-folder-sized').classes()).toContain('col-span-2')
  expect(icon.get('.desktop-folder-sized').classes()).toContain('row-span-3')
  expect(icon.get('[data-icon-tile]').classes()).toContain('h-full')

  // 1×1 → 3×3 小格，普通图标尺寸不变。
  await icon.setProps({ item: { id: 'folder', type: 'folder', title: '视频', children } })
  enterViewport()
  await flushPromises()
  expect(icon.findAll('img')).toHaveLength(9)
  expect(icon.find('.desktop-folder-sized').exists()).toBe(false)
  expect(icon.get('[data-icon-tile]').classes()).toContain('w-[56px]')
})

it('clears the truncated label while renaming so only the input text is visible', async () => {
  const icon = open([])
  await icon.setProps({ item: { id: 'folder', type: 'folder', title: '未命名文件夹' } })
  expect(icon.get('button').text()).toBe('未命名文件夹')
  await icon.setProps({ renaming: true })
  expect(icon.get('button').text()).toBe('')
  expect(icon.get<HTMLInputElement>('input').element.value).toBe('未命名文件夹')
})

it('distinguishes an empty folder from a single-item preview', async () => {
  const icon = open([])
  expect(icon.find('[data-empty-folder-glyph]').exists()).toBe(true)
  await icon.setProps({ item: { id: 'folder', type: 'folder', title: '视频', children: [link('one', '📺')] } })
  enterViewport()
  await flushPromises()
  expect(icon.find('[data-empty-folder-glyph]').exists()).toBe(false)
  expect(icon.get('.folder-icon-grid--single').text()).toBe('📺')
})

it('uses fill-based keyboard focus and drop feedback without a white ring', async () => {
  const icon = open([])
  expect(icon.get('button').classes()).toContain('focus-visible:bg-white/10')
  expect(icon.get('button').classes().some((name) => name.includes('ring-'))).toBe(false)
  await icon.setProps({ isDropTarget: true })
  expect(icon.get('[data-icon-tile]').classes()).toContain('bg-white/10')
  expect(icon.get('[data-icon-tile]').classes().some((name) => name.startsWith('ring-'))).toBe(false)
})

it('keeps explicit icons and uses a link symbol when an image does not load', async () => {
  vi.mocked(resolveFaviconUrl).mockRejectedValue(new Error('offline'))
  const icon = open([link('emoji', '📺'), link('custom', 'https://example.test/icon.png'), link('missing')])
  await flushPromises()
  enterViewport()
  await flushPromises()

  const grid = icon.get('[data-icon-tile] > [aria-hidden=true]')
  expect(grid.text()).toContain('📺')
  expect(grid.text()).not.toContain('M')
  expect(grid.findAll('svg')).toHaveLength(1)
  await grid.get('img').trigger('error')
  expect(grid.findAll('svg')).toHaveLength(2)
})
