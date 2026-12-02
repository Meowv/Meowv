import { mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { BOOT_RESULT_KEY } from '@/app/keys'
import { ApiClient, setApiClient } from '@/core/api/client'
import type { DesktopItem } from '@/types/desktop'
import DesktopShell from './DesktopShell.vue'
import { useDesktopStore } from './stores/desktop'

let desktop: VueWrapper | undefined

function link(id: string): DesktopItem {
  return { id, title: id, type: 'link', url: `https://example.test/${id}` }
}

function mountDesktop(pages: DesktopItem[][]) {
  const pinia = createPinia()
  const store = useDesktopStore(pinia)
  store.restoreStorage(null, { layout: { pages }, pendingSync: false })
  const wrapper = mount(DesktopShell, {
    attachTo: document.body,
    global: { plugins: [pinia], provide: { [BOOT_RESULT_KEY as symbol]: undefined } },
  })
  desktop = wrapper
  return { store, wrapper }
}

function tile(wrapper: VueWrapper, id: string): HTMLElement {
  return wrapper.get<HTMLElement>(`[data-item-id="${id}"]`).element
}

async function press(key: string, options: KeyboardEventInit = {}): Promise<boolean> {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })
  document.activeElement?.dispatchEvent(event)
  await nextTick()
  return event.defaultPrevented
}

beforeEach(() => {
  setApiClient(new ApiClient({ baseUrl: '/api/studio' }))
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
    this: HTMLElement,
  ) {
    const area = this.closest('[data-folder-panel], [data-page-drop]')
    const tiles = [...(area?.querySelectorAll('[data-item-id]') ?? [])]
    return new DOMRect(Math.max(0, tiles.indexOf(this)) * 100, 0, 80, 80)
  })
})

afterEach(() => {
  desktop?.unmount()
  desktop = undefined
  setApiClient(null)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('navigates the original slots after keyed tiles move and returns to the source without saving', async () => {
  const { store, wrapper } = mountDesktop([['Google', 'YouTube', 'GitHub', 'Bilibili'].map(link)])
  const original = store.layout
  const google = tile(wrapper, 'Google')
  const target = () => wrapper.get('[role="status"]').text()
  google.focus()
  await press(' ')

  await press('ArrowRight')
  expect(target()).toContain('目标：YouTube')
  expect(google.getBoundingClientRect().left).toBe(100)
  await press('ArrowRight')
  expect(target()).toContain('目标：GitHub')
  expect(google.getBoundingClientRect().left).toBe(200)
  await press('ArrowRight')
  expect(target()).toContain('目标：Bilibili')
  expect(google.getBoundingClientRect().left).toBe(300)

  await press('ArrowLeft')
  await press('ArrowLeft')
  await press('ArrowLeft')
  expect(target()).toContain('目标：Google')
  expect(google.getBoundingClientRect().left).toBe(0)
  await press('Enter')
  expect(store.layout).toBe(original)
  expect(store.canRollback).toBe(false)
  expect(document.activeElement).toBe(google)
})

it('cancels the preview and restores focus when the viewport size changes', async () => {
  const { store, wrapper } = mountDesktop([['Google', 'YouTube', 'GitHub'].map(link)])
  const original = store.layout
  const google = tile(wrapper, 'Google')
  google.focus()
  await press(' ')
  await press('ArrowRight')
  expect(google.getBoundingClientRect().left).toBe(100)

  vi.stubGlobal('innerWidth', 400)
  window.dispatchEvent(new Event('resize'))
  await nextTick()

  expect(google.getBoundingClientRect().left).toBe(0)
  expect(wrapper.find('[role="status"]').exists()).toBe(false)
  expect(document.activeElement).toBe(google)
  expect(store.layout).toBe(original)
  expect(store.canRollback).toBe(false)
})

it('lets Escape cancel a folder child drag, then reorders and moves the child onto the desktop', async () => {
  const folder: DesktopItem = {
    id: 'folder',
    title: 'Folder',
    type: 'folder',
    children: ['Alpha', 'Beta', 'Gamma'].map(link),
  }
  const { store, wrapper } = mountDesktop([[folder]])
  tile(wrapper, 'folder').focus()
  tile(wrapper, 'folder').click()
  await nextTick()

  tile(wrapper, 'Alpha').focus()
  await press(' ')
  await press('ArrowRight')
  await press('Escape')
  expect(wrapper.find('[data-folder-panel]').exists()).toBe(true)
  expect(document.activeElement).toBe(tile(wrapper, 'Alpha'))
  expect(store.layout.pages[0]?.[0]?.children?.map(({ id }) => id)).toEqual(['Alpha', 'Beta', 'Gamma'])

  await press(' ')
  await press('ArrowRight')
  await press('Enter')
  expect(store.layout.pages[0]?.[0]?.children?.map(({ id }) => id)).toEqual(['Beta', 'Alpha', 'Gamma'])
  expect(document.activeElement).toBe(tile(wrapper, 'Alpha'))

  await press(' ')
  await press('ArrowUp')
  expect(wrapper.get('[role="status"]').text()).toContain('目标：移出文件夹')
  await press('Enter')
  expect(wrapper.find('[data-folder-panel]').exists()).toBe(false)
  expect(store.layout.pages[0]?.map(({ id }) => id)).toEqual(['folder', 'Alpha'])
  expect(document.activeElement).toBe(tile(wrapper, 'Alpha'))
})

it('focuses the moved tile on a new page and the folder tile after moving inside it', async () => {
  const folder: DesktopItem = { id: 'folder', type: 'folder', title: 'Folder', children: [link('Beta')] }
  const { store, wrapper } = mountDesktop([[link('Alpha'), link('First')], [link('Second'), folder]])
  tile(wrapper, 'First').focus()
  await press(' ')
  await press('ArrowRight')
  expect(wrapper.get('[role="status"]').text()).toContain('目标：第 2 页')
  await press('ArrowLeft')
  expect(wrapper.get('[role="status"]').text()).toContain('目标：First')
  await press('ArrowRight')
  await press('Enter')
  expect(store.currentPage).toBe(1)
  expect(document.activeElement).toBe(tile(wrapper, 'First'))

  await press(' ')
  await press('ArrowLeft')
  await press('Enter')
  expect(store.layout.pages[1]?.find(({ id }) => id === 'folder')?.children?.map(({ id }) => id))
    .toEqual(['Beta', 'First'])
  expect(document.activeElement).toBe(tile(wrapper, 'folder'))
  tile(wrapper, 'folder').click()
  await nextTick()
  expect(wrapper.find('[data-folder-panel]').exists()).toBe(true)
})

it('leaves Space on a nested widget button alone and accepts it on the widget tile', async () => {
  const { wrapper } = mountDesktop([[
    { id: 'note', type: 'widget', title: 'Note', widgetType: 'stickyNote' },
  ]])
  const note = tile(wrapper, 'note')
  const button = note.querySelector('button')!
  button.focus()
  expect(await press(' ')).toBe(false)
  expect(note.getAttribute('aria-grabbed')).toBe('false')

  note.focus()
  expect(await press(' ')).toBe(true)
  expect(note.getAttribute('aria-grabbed')).toBe('true')
  await press('Escape')
  expect(document.activeElement).toBe(note)

  await press(' ')
  button.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))
  await nextTick()
  expect(note.getAttribute('aria-grabbed')).toBe('false')
})

it.each([
  { detail: 1, navigate: false, quiet: true },
  { detail: 0, navigate: false, quiet: false },
  { detail: 1, navigate: true, quiet: false },
])('restores folder focus after Escape (click detail $detail, keyboard navigation $navigate)', async ({
  detail, navigate, quiet,
}) => {
  const { wrapper } = mountDesktop([[{ id: 'folder', title: 'Folder', type: 'folder', children: [] }]])
  const trigger = tile(wrapper, 'folder')
  trigger.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }))
  await nextTick()
  expect(wrapper.get('[data-folder-dropout]').element).toBe(document.activeElement)
  if (navigate) await press('Tab')

  expect(await press('Escape')).toBe(true)
  expect(wrapper.find('[data-folder-dropout]').exists()).toBe(false)
  expect(document.activeElement).toBe(trigger)
  expect(trigger.hasAttribute('data-pointer-focus')).toBe(quiet)

  await press('Tab')
  expect(trigger.hasAttribute('data-pointer-focus')).toBe(false)
})

it.each([
  { detail: 1, navigate: false, quiet: true },
  { detail: 0, navigate: false, quiet: false },
  { detail: 1, navigate: true, quiet: false },
])('returns focus to Add when closing the link dialog (click detail $detail, keyboard navigation $navigate)', async ({
  detail, navigate, quiet,
}) => {
  const { wrapper } = mountDesktop([[{ id: 'folder', title: 'Folder', type: 'folder', children: [] }]])
  tile(wrapper, 'folder').click()
  await nextTick()

  const add = wrapper.get<HTMLButtonElement>('[data-folder-add]').element
  add.focus()
  add.dispatchEvent(new MouseEvent('click', { detail, bubbles: true }))
  await nextTick()
  await nextTick()
  expect(wrapper.find('#item-url').exists()).toBe(true)
  if (navigate) await press('Tab')

  expect(await press('Escape')).toBe(true)
  expect(wrapper.find('#item-url').exists()).toBe(false)
  expect(wrapper.find('[data-folder-dropout]').exists()).toBe(true)
  expect(document.activeElement).toBe(add)
  expect(add.hasAttribute('data-pointer-focus')).toBe(quiet)

  await press('Tab')
  expect(add.hasAttribute('data-pointer-focus')).toBe(false)
})

it('keeps an already focused folder in pointer mode while the mouse is held down', async () => {
  const { wrapper } = mountDesktop([[{ id: 'folder', title: 'Folder', type: 'folder', children: [] }]])
  const trigger = tile(wrapper, 'folder')
  trigger.focus()

  trigger.dispatchEvent(new PointerEvent('pointerdown', {
    bubbles: true, button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse',
  }))
  await nextTick()
  expect(document.activeElement).toBe(trigger)
  expect(trigger.hasAttribute('data-pointer-focus')).toBe(true)

  await press('Tab')
  expect(trigger.hasAttribute('data-pointer-focus')).toBe(false)
})
