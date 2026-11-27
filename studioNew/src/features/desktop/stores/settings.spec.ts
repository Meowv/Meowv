import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, expect, it } from 'vitest'
import { useSettingsStore } from './settings'

beforeEach(() => setActivePinia(createPinia()))

it('starts without automatic locking and preserves an existing chosen interval', () => {
  const settings = useSettingsStore()
  settings.restoreStorage(null, null)
  expect(settings.lockIdleTimeout).toBe(0)

  settings.restoreStorage(null, { lockIdleTimeout: 900, language: 'zh' })
  expect(settings.lockIdleTimeout).toBe(900)
  expect(settings.language).toBe('zh')

  settings.restoreStorage(null, { lockIdleTimeout: 300, language: 'en' })
  expect(settings.lockIdleTimeout).toBe(300)
  expect(settings.language).toBe('en')
})
