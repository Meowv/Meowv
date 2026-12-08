import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import entryHtml from '../../index.html?raw'
import { createStartupScreen } from './startupScreen'

const reload = vi.fn()

function loadEntry() {
  const entry = new DOMParser().parseFromString(entryHtml, 'text/html')
  document.documentElement.setAttribute('data-studio-boot', '')
  document.body.innerHTML = entry.body.innerHTML
  const fallback = entry.querySelector('head script:not([src])')!
  new Function(fallback.textContent!)()
  const screen = document.getElementById('studio-boot')!
  const root = document.getElementById('app')!
  const progress = screen.querySelector('[role="progressbar"]')!
  return { root, screen, progress, startup: createStartupScreen(root, screen) }
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  vi.stubGlobal('location', { reload })
  sessionStorage.clear()
})

afterEach(() => {
  document.dispatchEvent(new Event('studio:boot-ready'))
  document.body.replaceChildren()
  document.documentElement.removeAttribute('data-studio-boot')
  sessionStorage.clear()
  reload.mockClear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('only reaches 100% at desktop readiness and cleans up immediately on a fast start', () => {
  vi.spyOn(performance, 'now').mockReturnValue(80)
  const { root, screen, progress, startup } = loadEntry()
  expect(root.hasAttribute('inert')).toBe(true)
  startup.report('entry')
  startup.report('layout')
  startup.report('account')
  expect(progress.getAttribute('aria-valuenow')).toBe('75')
  startup.report('route')
  expect(progress.getAttribute('aria-valuenow')).toBe('90')

  startup.finish()
  startup.finish()
  expect(progress.getAttribute('aria-valuenow')).toBe('100')
  expect(root.hasAttribute('inert')).toBe(false)
  expect(screen.isConnected).toBe(false)
  expect(document.documentElement.hasAttribute('data-studio-boot')).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it('enables interaction immediately and removes the fading screen even without a transition event', () => {
  vi.spyOn(performance, 'now').mockReturnValue(600)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  const { root, screen, startup } = loadEntry()
  startup.finish()
  expect(root.hasAttribute('inert')).toBe(false)
  expect(root.classList.contains('studio-boot-enter')).toBe(true)
  expect(screen.dataset.state).toBe('exiting')

  vi.advanceTimersByTime(240)
  expect(screen.isConnected).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it('skips the entrance and exit animations with reduced motion', () => {
  vi.spyOn(performance, 'now').mockReturnValue(500)
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  const { root, screen, startup } = loadEntry()
  startup.finish()
  expect(root.classList.contains('studio-boot-enter')).toBe(false)
  expect(screen.isConnected).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

it.each(['entry resource', 'timeout', 'initialization'])('reloads once after %s failure', (failure) => {
  const { root, screen, progress, startup } = loadEntry()
  startup.report('entry')
  if (failure === 'timeout') vi.advanceTimersByTime(15_000)
  else if (failure === 'initialization') startup.fail()
  else document.querySelector('script[type="module"]')!.dispatchEvent(new Event('error'))

  expect(screen.dataset.state).toBe('failed')
  expect(reload).toHaveBeenCalledOnce()
  expect(document.getElementById('studio-boot-recovery')).toBeNull()
  expect(document.getElementById('studio-boot-reload')).toBeNull()
  expect(document.querySelector('noscript')).toBeNull()
  expect(document.querySelector('button')).toBeNull()
  startup.report('route')
  startup.finish()
  expect(progress.getAttribute('aria-valuenow')).toBe('20')
  expect(root.hasAttribute('inert')).toBe(true)
  expect(screen.isConnected).toBe(true)
  expect(vi.getTimerCount()).toBe(0)
})

it('does not reload again when a retry also fails', () => {
  sessionStorage.setItem('studio-boot-retried', '1')
  const { screen, startup } = loadEntry()
  startup.fail()

  expect(screen.dataset.state).toBe('failed')
  expect(reload).not.toHaveBeenCalled()
})

it('clears the retry flag after a successful start', () => {
  sessionStorage.setItem('studio-boot-retried', '1')
  const { startup } = loadEntry()
  startup.finish()

  expect(sessionStorage.getItem('studio-boot-retried')).toBeNull()
  expect(reload).not.toHaveBeenCalled()
})
