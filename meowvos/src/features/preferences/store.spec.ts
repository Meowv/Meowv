import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it, vi } from 'vitest'
import { ScopedStorage } from '@/core/storage/scopedStorage'
import { MemoryStorageAdapter } from '@/core/storage/storage'
import { THEME_COLORS, usePreferencesStore } from './store'

const tokenSource = readFileSync(
  resolve(process.cwd(), 'src/shared/styles/tokens.css'),
  'utf8',
)

beforeEach(() => setActivePinia(createPinia()))

it('keeps the CSS accent token in sync with the default theme color', () => {
  const cssAccent = tokenSource.match(/^\s*--accent:\s*(#[0-9a-fA-F]{3,8})\s*;/m)?.[1]
  expect(cssAccent).toBeTruthy()
  expect(cssAccent!.toLowerCase()).toBe(THEME_COLORS.green.toLowerCase())
})

it('stores both ends of the Dock size range', async () => {
  const { settings, target } = setupStorage()
  for (const size of [24, 32]) {
    await settings.setDock('dockSize', size)
    settings.restoreStorage(target, await settings.readStorage(target))
    expect(settings.dock.dockSize).toBe(size)
  }
  settings.restoreStorage(target, { dockSize: 96 })
  expect(settings.dock.dockSize).toBe(32)
})

it('retains the stronger Dock magnification after reloading settings', async () => {
  const { settings, target } = setupStorage()
  expect(settings.dock.dockMagnification).toBe(1.8)
  settings.previewDock({ dockMagnification: 2.5 })
  expect(settings.previewingDockMagnification).toBe(true)
  await settings.setDock('dockMagnification', 2.5)
  settings.clearDockPreview('dockMagnification', 2.5)
  settings.restoreStorage(target, await settings.readStorage(target))
  expect(settings.previewingDockMagnification).toBe(false)
  expect(settings.dock.dockMagnification).toBe(2.5)
})

it('defaults to green and restores the selected theme from local storage', async () => {
  const { settings, target } = setupStorage()
  expect(settings.themeColor).toBe('green')
  await settings.setThemeColor('purple')
  settings.restoreStorage(target, await settings.readStorage(target))
  expect(settings.themeColor).toBe('purple')
})

it('syncs appearance and theme color with remote preferences', async () => {
  const { settings, target } = setupStorage()
  expect(settings.appearance).toBe('system')
  const remote = vi.fn(async (_preferences: unknown) => ({ revision: 1, preferences: {} }))
  settings.bindRemote(async () => ({ revision: 0, preferences: {} }), remote, () => true)

  await Promise.all([settings.setAppearance('dark'), settings.setThemeColor('yellow')])
  expect(await settings.pullRemote()).toBe(true)
  expect(remote).toHaveBeenCalledOnce()
  expect(remote.mock.calls[0]?.[0]).toMatchObject({ appearance: 'dark', themeColor: 'yellow' })
  settings.stopRemote()

  settings.bindRemote(async () => ({
    revision: 2,
    preferences: { appearance: 'light', themeColor: 'purple' },
  }), async () => ({ revision: 2, preferences: {} }), () => true)
  expect(await settings.pullRemote()).toBe(true)
  settings.stopRemote()
  settings.restoreStorage(target, await settings.readStorage(target))
  expect(settings.appearance).toBe('light')
  expect(settings.themeColor).toBe('purple')

  settings.restoreStorage(target, { appearance: 'unknown' as never, themeColor: 'unknown' as never })
  expect(settings.appearance).toBe('system')
  expect(settings.themeColor).toBe('green')
})

it('starts without automatic locking and preserves an existing chosen interval', () => {
  const settings = usePreferencesStore()
  settings.restoreStorage(null, null)
  expect(settings.lockIdleTimeout).toBe(0)
  expect(settings.holdSpaceToLock).toBe(false)

  settings.restoreStorage(null, { lockIdleTimeout: 900, holdSpaceToLock: true, language: 'zh' })
  expect(settings.lockIdleTimeout).toBe(900)
  expect(settings.holdSpaceToLock).toBe(true)
  expect(settings.language).toBe('zh')

  // 旧数据仍可能含有不支持的语言；必须回退到中文。
  settings.restoreStorage(null, { lockIdleTimeout: 300, language: 'en' as never })
  expect(settings.lockIdleTimeout).toBe(300)
  expect(settings.language).toBe('zh')
})

it('syncs holdSpaceToLock with remote preferences', async () => {
  const { settings } = setupStorage('account')
  const remote = vi.fn(async (_preferences: unknown) => ({ revision: 1, preferences: {} }))
  settings.bindRemote(async () => ({ revision: 0, preferences: {} }), remote, () => true)
  await settings.setHoldSpaceToLock(true)
  expect(await settings.pullRemote()).toBe(true)
  expect(remote.mock.calls[0]?.[0]).toMatchObject({ holdSpaceToLock: true })
  settings.stopRemote()
})

it('syncs the lock-screen avatar switch with remote preferences', async () => {
  const { settings, target } = setupStorage()
  expect(settings.lockScreenAvatar).toBe(false)

  const remote = vi.fn(async (_preferences: unknown) => ({ revision: 1, preferences: {} }))
  settings.bindRemote(async () => ({ revision: 0, preferences: {} }), remote, () => true)

  await settings.setLockScreenAvatar(true)
  expect(await settings.pullRemote()).toBe(true)
  expect(remote).toHaveBeenCalledOnce()
  expect(remote.mock.calls[0]?.[0]).toMatchObject({ lockScreenAvatar: true })
  settings.stopRemote()

  settings.bindRemote(async () => ({ revision: 2, preferences: { lockScreenAvatar: false } }),
    async () => ({ revision: 2, preferences: {} }), () => true)
  expect(await settings.pullRemote()).toBe(true)
  settings.stopRemote()
  expect(settings.lockScreenAvatar).toBe(false)

  settings.restoreStorage(target, { lockScreenAvatar: 'yes' as never })
  expect(settings.lockScreenAvatar).toBe(false)
})

it('defaults to following the system time zone and keeps the choice out of remote preferences', async () => {
  const { settings, target } = setupStorage()
  expect(settings.timeZone).toBe('')

  const remote = vi.fn(async () => ({ revision: 2, preferences: {} }))
  settings.bindRemote(async () => ({ revision: 0, preferences: {} }), remote, () => true)

  await settings.setTimeZone('Asia/Tokyo')
  expect(settings.timeZone).toBe('Asia/Tokyo')
  expect(remote).not.toHaveBeenCalled()

  settings.restoreStorage(target, await settings.readStorage(target))
  expect(settings.timeZone).toBe('Asia/Tokyo')

  // 空值表示「跟随系统」；浏览器不认识的时区同样回落，而不是存进去。
  await settings.setTimeZone('')
  expect(settings.timeZone).toBe('')
  await settings.setTimeZone('Mars/Olympus')
  expect(settings.timeZone).toBe('')
  settings.restoreStorage(target, { timeZone: 'Nowhere/Nothing' })
  expect(settings.timeZone).toBe('')
  settings.stopRemote()
})

it('defaults to Chinese and ignores unsupported stored or remote locales', async () => {
  const settings = usePreferencesStore()
  settings.restoreStorage(null, null)
  expect(settings.language).toBe('zh')

  settings.bindRemote(async () => ({ revision: 1, preferences: { language: 'en' } }), async () => ({ revision: 1, preferences: {} }), () => true)
  expect(await settings.pullRemote()).toBe(true)
  expect(settings.language).toBe('zh')
})

it('keeps the current wallpaper if browser storage rejects the replacement', async () => {
  const settings = usePreferencesStore()
  const storage = new MemoryStorageAdapter()
  const target = new ScopedStorage(storage, { serverOrigin: 'https://meowv-os.example', userId: null })
  const previous = 'https://example.test/current.png'
  settings.restoreStorage(target, { backgroundImage: previous })
  const remote = vi.fn()
  settings.bindRemote(async () => ({ revision: 0, preferences: {} }), remote, () => true)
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
  const target = new ScopedStorage(adapter, { serverOrigin: 'https://meowv-os.example', userId })
  const settings = usePreferencesStore()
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
  settings.bindRemote(async () => ({ revision: 0, preferences: {} }), remote, () => true)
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


it('retries offline preferences from storage and saves against the confirmed revision', async () => {
  const { settings, target } = setupStorage('account')
  const cloud = { preferences: { linkOpenMode: 'new-tab' }, revision: 2 }
  const save = vi.fn(async () => { throw new Error('offline') })
  settings.bindRemote(async () => cloud, save, () => true)
  await settings.pullRemote()
  await settings.setLinkOpenMode('same-tab')
  expect(await settings.pullRemote()).toBe(false)
  const saved = await settings.readStorage(target)
  expect(saved?.pendingPreferenceKeys).toEqual(['linkOpenMode'])
  settings.stopRemote()
  settings.restoreStorage(target, saved)
  const retry = vi.fn(async () => ({ revision: 3, preferences: { linkOpenMode: 'same-tab' } }))
  settings.bindRemote(async () => cloud, retry, () => true)
  expect(await settings.pullRemote()).toBe(true)
  expect(retry).toHaveBeenCalledWith(expect.objectContaining({ linkOpenMode: 'same-tab' }), 2, expect.any(AbortSignal))
  expect((await settings.readStorage(target))?.pendingPreferenceKeys).toEqual([])
  settings.stopRemote()
})

it('requires a choice when both sides edited preferences', async () => {
  const { settings } = setupStorage('account')
  let cloud = { preferences: { lockIdleTimeout: 600 }, revision: 1 }
  const save = vi.fn(async () => ({ revision: 3, preferences: { lockIdleTimeout: 300 } }))
  settings.bindRemote(async () => cloud, save, () => true)
  await settings.pullRemote()
  await settings.setLockIdleTimeout(300)
  cloud = { preferences: { lockIdleTimeout: 900 }, revision: 2 }
  expect(await settings.pullRemote()).toBe(false)
  expect(settings.preferenceConflict).toEqual(cloud)
  expect(save).not.toHaveBeenCalled()
  expect(await settings.resolvePreferences(true)).toBe(true)
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ lockIdleTimeout: 300 }), 2, expect.any(AbortSignal))
  expect(settings.preferenceConflict).toBeNull()
  settings.stopRemote()
})

it('keeps a data-URL wallpaper off the cloud and preserves it when pulling preferences', async () => {
  const { settings } = setupStorage('account')
  const save = vi.fn(async () => ({ revision: 2, preferences: {} }))
  settings.bindRemote(async () => ({ revision: 1, preferences: { backgroundImage: 'https://example.test/old.png' } }), save, () => true)
  const local = 'data:image/png;base64,iVBORw0KGgo='
  await settings.setBackgroundImage(local)
  expect(await settings.pullRemote()).toBe(true)
  expect(settings.backgroundImage).toBe(local)
  expect(save).not.toHaveBeenCalled()
  settings.stopRemote()
})

it('never uploads a legacy built-in identifier', async () => {
  const { settings } = setupStorage('account')
  const save = vi.fn(async () => ({ revision: 1, preferences: {} }))
  settings.bindRemote(async () => ({ revision: 0, preferences: {} }), save, () => true)
  await settings.setBackgroundImage('builtin-wallpaper:1')
  expect(await settings.pullRemote()).toBe(true)
  expect(save).not.toHaveBeenCalled()
  settings.stopRemote()
})

it('keeps an edit made during an acknowledged preference write queued at the new revision', async () => {
  const { settings, target } = setupStorage('account')
  let cloud = { revision: 0, preferences: {} as Record<string, unknown> }
  const gate = deferred<{ revision: number; preferences: Record<string, unknown> }>()
  const save = vi.fn(() => gate.promise)
  settings.bindRemote(async () => cloud, save, () => true)
  await settings.setLockIdleTimeout(300)
  const pending = settings.pullRemote()
  await vi.waitFor(() => expect(save).toHaveBeenCalledOnce())
  await settings.setLockIdleTimeout(900)
  cloud = { revision: 1, preferences: { lockIdleTimeout: 300 } }
  gate.resolve(cloud)
  expect(await pending).toBe(true)
  expect(settings.lockIdleTimeout).toBe(900)
  expect(await target.getJson('settings')).toMatchObject({ revision: 1, pendingPreferenceKeys: ['lockIdleTimeout'] })
  settings.stopRemote()
})

it('applies defaults when the user explicitly chooses an empty cloud preference document', async () => {
  const { settings } = setupStorage('account')
  settings.bindRemote(async () => ({ revision: 1, preferences: {} }), async () => ({ revision: 2, preferences: {} }), () => true)
  await settings.setLockIdleTimeout(300)
  await settings.pullRemote()
  expect(settings.preferenceConflict).not.toBeNull()
  expect(await settings.resolvePreferences(false)).toBe(true)
  expect(settings.lockIdleTimeout).toBe(0)
  settings.stopRemote()
})

it('syncs new Dock and Stage preferences and keeps existing local Stage preferences', async () => {
  const { settings, target } = setupStorage('stage-user')
  expect(settings.stageManager).toBe(false)
  expect(settings.stageAutoHide).toBe(false)
  await Promise.all([settings.setStageManager(true), settings.setStageAutoHide(true)])
  expect(settings.stageManager).toBe(true)
  expect(settings.stageAutoHide).toBe(true)
  settings.restoreStorage(target, await settings.readStorage(target))
  expect(settings.stageManager).toBe(true)
  expect(settings.stageAutoHide).toBe(true)
  const savedRemote: Record<string, unknown>[] = []
  let revision = 0
  let remote: Record<string, unknown> = { language: 'zh', lockIdleTimeout: 300 }
  settings.bindRemote(
    async () => ({ revision, preferences: remote }),
    async (preferences) => {
      savedRemote.push(preferences)
      remote = preferences
      return { revision: ++revision, preferences }
    },
    () => true,
  )
  await settings.pullRemote()
  expect(settings.stageManager).toBe(true)
  expect(settings.stageAutoHide).toBe(true)
  await settings.setDock('dockSize', 28)
  expect(await settings.pullRemote()).toBe(true)
  expect(savedRemote).toContainEqual(expect.objectContaining({ stageManager: true, stageAutoHide: true, dockSize: 28 }))
  settings.stopRemote()
  settings.restoreStorage(null, null)
  expect(settings.stageManager).toBe(false)
  expect(settings.stageAutoHide).toBe(false)
  expect(settings.dock.dockSize).toBe(32)
})

it('merges preferences when each side edited a different field', async () => {
  const { settings } = setupStorage('account')
  let cloud = { revision: 1, preferences: { lockIdleTimeout: 600, themeColor: 'green' } }
  const save = vi.fn(async () => ({ revision: 2, preferences: { lockIdleTimeout: 900, themeColor: 'purple' } }))
  settings.bindRemote(async () => cloud, save, () => true)

  await settings.pullRemote()
  await settings.setThemeColor('purple')

  // 远端只改了锁屏超时，本地只改了主题色：应自动合并而不是提示冲突。
  cloud = { revision: 2, preferences: { lockIdleTimeout: 900, themeColor: 'green' } }
  expect(await settings.pullRemote()).toBe(true)

  expect(settings.preferenceConflict).toBeNull()
  expect(settings.themeColor).toBe('purple')
  expect(settings.lockIdleTimeout).toBe(900)
  expect(save).toHaveBeenCalledWith(
    expect.objectContaining({ lockIdleTimeout: 900, themeColor: 'purple' }),
    2,
    expect.any(AbortSignal),
  )
  settings.stopRemote()
})
