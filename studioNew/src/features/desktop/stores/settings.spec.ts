import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { MemoryStorageAdapter } from '@/core/storage/storage'
import { useSettingsStore } from './settings'
import { BUILTIN_WALLPAPERS } from '../data/defaultLayout'

beforeEach(() => setActivePinia(createPinia()))

it('starts without automatic locking and preserves an existing chosen interval', () => {
  const settings = useSettingsStore()
  settings.restoreStorage(null, null)
  expect(settings.lockIdleTimeout).toBe(0)

  settings.restoreStorage(null, { lockIdleTimeout: 900, language: 'zh' })
  expect(settings.lockIdleTimeout).toBe(900)
  expect(settings.language).toBe('zh')

  // Legacy data may still contain an unsupported locale; it must fall back to Chinese.
  settings.restoreStorage(null, { lockIdleTimeout: 300, language: 'en' as never })
  expect(settings.lockIdleTimeout).toBe(300)
  expect(settings.language).toBe('zh')
})

it('defaults to Chinese and ignores unsupported stored or remote locales', async () => {
  const settings = useSettingsStore()
  settings.restoreStorage(null, null)
  expect(settings.language).toBe('zh')

  settings.bindRemote(async () => ({ language: 'en' }), async () => {}, () => true)
  expect(await settings.pullRemote()).toBe(true)
  expect(settings.language).toBe('zh')
})

it('keeps the current wallpaper if browser storage rejects the replacement', async () => {
  const settings = useSettingsStore()
  const storage = new MemoryStorageAdapter()
  const target = new ScopedStorage(storage, { serverOrigin: 'https://studio.example', userId: null })
  const previous = 'https://example.test/current.png'
  settings.restoreStorage(target, { backgroundImage: previous })
  const remote = vi.fn()
  settings.bindRemote(async () => ({}), remote, () => true)
  vi.spyOn(storage, 'set').mockRejectedValueOnce(new DOMException('Quota reached', 'QuotaExceededError'))

  await expect(settings.setBackgroundImage('https://example.test/large.png')).rejects.toThrow('Quota reached')
  expect(settings.backgroundImage).toBe(previous)
  expect(remote).not.toHaveBeenCalled()
})

it('previews a wallpaper without persisting it and restores the saved image on clear', async () => {
  const { settings, adapter } = setupStorage()
  const saved = settings.backgroundImage
  const writes = vi.spyOn(adapter, 'set')

  settings.previewWallpaper('https://example.test/preview.png')
  expect(settings.displayBackgroundImage).toBe('https://example.test/preview.png')
  expect(settings.backgroundImage).toBe(saved)
  expect(writes).not.toHaveBeenCalled()

  settings.clearWallpaperPreview()
  expect(settings.displayBackgroundImage).toBe(saved)
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function setupStorage(userId: string | null = null) {
  const adapter = new MemoryStorageAdapter()
  const target = new ScopedStorage(adapter, { serverOrigin: 'https://studio.example', userId })
  const settings = useSettingsStore()
  settings.restoreStorage(target, { backgroundImage: 'https://example.test/current.png' })
  return { settings, adapter, target }
}

it('serializes wallpaper and general preference writes without losing either change', async () => {
  const { settings, adapter, target } = setupStorage()
  const gate = deferred<void>()
  const originalSet = adapter.set.bind(adapter)
  vi.spyOn(adapter, 'set').mockImplementationOnce(async (key, value) => {
    await gate.promise
    await originalSet(key, value)
  })

  const wallpaper = settings.setBackgroundImage('https://example.test/next.png')
  await vi.waitFor(() => expect(adapter.set).toHaveBeenCalledTimes(1))
  const language = settings.setLanguage('zh')
  expect(settings.backgroundImage).toBe('https://example.test/current.png')
  gate.resolve()
  await Promise.all([wallpaper, language])

  expect(await target.getJson('settings')).toMatchObject({
    language: 'zh', backgroundImage: 'https://example.test/next.png',
  })
  expect(settings.language).toBe('zh')
  expect(settings.backgroundImage).toBe('https://example.test/next.png')
})

it('recovers the write queue after a rejected wallpaper while keeping later settings', async () => {
  const { settings, adapter, target } = setupStorage()
  vi.spyOn(adapter, 'set').mockRejectedValueOnce(new Error('No space'))
  const wallpaper = settings.setBackgroundImage('https://example.test/large.png')
  const language = settings.setLanguage('zh')
  await expect(wallpaper).rejects.toThrow('No space')
  await language
  expect(await target.getJson('settings')).toMatchObject({
    language: 'zh', backgroundImage: 'https://example.test/current.png',
  })
})

it('finishes an in-flight write in its original account without changing the new account', async () => {
  const { settings, adapter, target } = setupStorage('account-a')
  const gate = deferred<void>()
  const originalSet = adapter.set.bind(adapter)
  vi.spyOn(adapter, 'set').mockImplementationOnce(async (key, value) => {
    await gate.promise
    await originalSet(key, value)
  })
  const remote = vi.fn()
  settings.bindRemote(async () => ({}), remote, () => true)
  const wallpaper = settings.setBackgroundImage('https://example.test/account-a.png')
  await vi.waitFor(() => expect(adapter.set).toHaveBeenCalledTimes(1))
  settings.stopRemote()
  const other = new ScopedStorage(adapter, { ...target.scope, userId: 'account-b' })
  settings.restoreStorage(other, { language: 'zh', backgroundImage: 'https://example.test/account-b.png' })
  gate.resolve()
  await wallpaper
  expect(settings.backgroundImage).toBe('https://example.test/account-b.png')
  expect(settings.language).toBe('zh')
  expect(await target.getJson('settings')).toMatchObject({ backgroundImage: 'https://example.test/account-a.png' })
  expect(await other.getJson('settings')).toBeNull()
  expect(remote).not.toHaveBeenCalled()
})

it('ignores a cloud response started before a new wallpaper choice', async () => {
  const { settings } = setupStorage()
  const reply = deferred<Record<string, unknown>>()
  const getter = vi.fn(() => reply.promise)
  settings.bindRemote(getter, async () => {}, () => true)
  const pull = settings.pullRemote()
  await vi.waitFor(() => expect(getter).toHaveBeenCalled())
  await settings.setBackgroundImage('https://example.test/new.png')
  reply.resolve({ backgroundImage: 'https://example.test/stale.png', language: 'zh' })
  expect(await pull).toBe(false)
  expect(settings.backgroundImage).toBe('https://example.test/new.png')
  expect(settings.language).toBe('zh')
})

it('syncs the committed settings after a pull overlaps a pending local write', async () => {
  const { settings, adapter } = setupStorage()
  const gate = deferred<void>()
  const originalSet = adapter.set.bind(adapter)
  vi.spyOn(adapter, 'set').mockImplementationOnce(async (key, value) => {
    await gate.promise
    await originalSet(key, value)
  })
  const getter = vi.fn(async () => ({ backgroundImage: 'https://example.test/stale.png' }))
  const setter = vi.fn(async () => {})
  settings.bindRemote(getter, setter, () => true)
  const wallpaper = settings.setBackgroundImage('https://example.test/new.png')
  await vi.waitFor(() => expect(adapter.set).toHaveBeenCalledTimes(1))
  const pull = settings.pullRemote()
  gate.resolve()
  await wallpaper
  expect(await pull).toBe(true)
  expect(getter).not.toHaveBeenCalled()
  expect(setter).toHaveBeenCalledWith(expect.objectContaining({ backgroundImage: 'https://example.test/new.png' }), expect.any(AbortSignal))
})

it('keeps local image references out of cloud preferences', async () => {
  const { settings } = setupStorage()
  const setter = vi.fn(async () => {})
  settings.bindRemote(async () => ({}), setter, () => true)
  const reference = 'local-wallpaper:12345678-1234-1234-1234-123456789abc'
  await settings.setBackgroundImage(reference)
  await vi.waitFor(() => expect(setter).toHaveBeenCalledWith(expect.objectContaining({ backgroundImage: null }), expect.any(AbortSignal)))
  expect(settings.backgroundImage).toBe(reference)
})

it('persists and syncs a built-in selection using a stable identifier', async () => {
  const { settings, target } = setupStorage()
  const setter = vi.fn(async () => {})
  settings.bindRemote(async () => ({}), setter, () => true)
  await settings.setBackgroundImage(BUILTIN_WALLPAPERS[1]!)
  expect(await target.getJson('settings')).toMatchObject({ backgroundImage: 'builtin-wallpaper:1' })
  expect(settings.backgroundImage).toBe(BUILTIN_WALLPAPERS[1])
  await vi.waitFor(() => expect(setter).toHaveBeenCalledWith(expect.objectContaining({ backgroundImage: 'builtin-wallpaper:1' }), expect.any(AbortSignal)))
})

it('restores a cloud built-in identifier to the current asset URL', async () => {
  const { settings, target } = setupStorage()
  settings.bindRemote(async () => ({ backgroundImage: 'builtin-wallpaper:1' }), async () => {}, () => true)
  expect(await settings.pullRemote()).toBe(true)
  expect(settings.backgroundImage).toBe(BUILTIN_WALLPAPERS[1])
  expect(await target.getJson('settings')).toMatchObject({ backgroundImage: 'builtin-wallpaper:1' })
})

it('adopts a cloud wallpaper mutation locally without rewriting other account preferences', async () => {
  const { settings, target } = setupStorage()
  const setter = vi.fn(async () => {})
  settings.bindRemote(async () => ({}), setter, () => true)
  const reference = 'cloud-wallpaper:' + 'a'.repeat(64)
  expect(await settings.adoptCloudWallpaper(reference)).toBe(true)
  expect(await target.getJson('settings')).toMatchObject({ backgroundImage: reference })
  expect(settings.backgroundImage).toBe(reference)
  expect(setter).not.toHaveBeenCalled()
})

it('retries only locally changed fields after reload and leaves another device wallpaper intact', async () => {
  const { settings, target } = setupStorage('account-a')
  const cloud = { language: 'legacy', backgroundImage: 'cloud-wallpaper:' + 'b'.repeat(64) }
  const save = vi.fn(async (_fields: Record<string, unknown>): Promise<void> => { throw new Error('offline') })
  settings.bindRemote(async () => cloud, save, () => true)
  await settings.setLanguage('zh')
  await vi.waitFor(() => expect(save).toHaveBeenCalledWith({ language: 'zh' }, expect.any(AbortSignal)))
  const persisted = await settings.readStorage(target)
  expect(persisted?.pendingPreferenceKeys).toEqual(['language'])
  settings.stopRemote()
  settings.restoreStorage(target, persisted)
  save.mockImplementation(async fields => { Object.assign(cloud, fields) })
  expect(await settings.pullRemote(true)).toBe(true)
  expect(save).toHaveBeenLastCalledWith({ language: 'zh' }, expect.any(AbortSignal))
  expect(cloud).toEqual({ language: 'zh', backgroundImage: 'cloud-wallpaper:' + 'b'.repeat(64) })
  expect(settings.backgroundImage).toBe(cloud.backgroundImage)
  expect((await settings.readStorage(target))?.pendingPreferenceKeys).toEqual([])
})

it('keeps a newer same-field edit queued when the earlier write is acknowledged', async () => {
  const { settings } = setupStorage()
  const ack = deferred<void>()
  const save = vi.fn(async () => {}).mockReturnValueOnce(ack.promise)
  settings.bindRemote(async () => ({}), save, () => true)
  await settings.setLinkOpenMode('new-tab')
  await vi.waitFor(() => expect(save).toHaveBeenCalledWith({ linkOpenMode: 'new-tab' }, expect.any(AbortSignal)))
  await settings.setLinkOpenMode('same-tab')
  ack.resolve()
  await vi.waitFor(() => expect(save).toHaveBeenLastCalledWith({ linkOpenMode: 'same-tab' }, expect.any(AbortSignal)))
  expect(save).toHaveBeenCalledTimes(2)
})

it('places an explicit cloud upload after an in-flight local wallpaper update', async () => {
  const { settings, target } = setupStorage()
  const ack = deferred<void>()
  const save = vi.fn(() => ack.promise)
  settings.bindRemote(async () => ({}), save, () => true)
  await settings.setBackgroundImage('local-wallpaper:12345678-1234-1234-1234-123456789abc')
  await vi.waitFor(() => expect(save).toHaveBeenCalled())
  const uploaded = 'cloud-wallpaper:' + 'c'.repeat(64)
  const upload = vi.fn(async () => settings.adoptCloudWallpaper(uploaded))
  const task = settings.queueCloudWallpaperMutation(upload)
  await Promise.resolve()
  expect(upload).not.toHaveBeenCalled()
  ack.resolve()
  await expect(task).resolves.toBe(true)
  expect(settings.backgroundImage).toBe(uploaded)
  expect((await settings.readStorage(target))?.pendingPreferenceKeys).toEqual([])
  expect(save).toHaveBeenCalledTimes(1)
})

it('recognizes prior asset paths and rewrites them as stable identifiers on save', async () => {
  const { settings, target } = setupStorage()
  settings.restoreStorage(target, { backgroundImage: '/assets/bg2-old-content-hash.webp' })
  expect(settings.backgroundImage).toBe(BUILTIN_WALLPAPERS[1])
  await settings.setLanguage('zh')
  expect(await target.getJson('settings')).toMatchObject({ backgroundImage: 'builtin-wallpaper:1' })
})

it('syncs cloud references and returns to the default when the server clears a cloud image', async () => {
  const { settings } = setupStorage()
  const reference = 'cloud-wallpaper:' + 'a'.repeat(64)
  const setter = vi.fn(async () => {})
  settings.bindRemote(async () => ({ backgroundImage: null }), setter, () => true)
  await settings.setBackgroundImage(reference)
  await vi.waitFor(() => expect(setter).toHaveBeenCalledWith(expect.objectContaining({ backgroundImage: reference }), expect.any(AbortSignal)))
  await settings.readStorage(null)
  await settings.pullRemote()
  expect(settings.backgroundImage).toBe(BUILTIN_WALLPAPERS[0])
})
