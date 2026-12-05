const PROGRESS = {
  entry: 20,
  account: 40,
  layout: 75,
  route: 90,
} as const

export type StartupMilestone = keyof typeof PROGRESS

export function createStartupScreen(root: HTMLElement, screen: HTMLElement) {
  const progress = screen.querySelector<HTMLElement>('[role="progressbar"]')!
  let current = 0
  const pending = () => screen.dataset.state === 'loading'

  function update(value: number): void {
    if (!pending() || value <= current) return
    current = value
    progress.setAttribute('aria-valuenow', String(value))
    progress.style.setProperty('--studio-boot-progress', String(value / 100))
  }

  function finish(): void {
    if (!pending()) return
    update(100)
    document.dispatchEvent(new Event('studio:boot-ready'))
    screen.dataset.state = 'exiting'
    root.removeAttribute('inert')

    if (performance.now() < 200 || document.visibilityState === 'hidden' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      remove()
      return
    }

    root.classList.add('studio-boot-enter')
    screen.addEventListener('transitionend', onTransitionEnd)
    // 后台标签页及没有 transitionend 的环境也必须清理遮罩。
    const cleanup = window.setTimeout(end, 240)

    function onTransitionEnd(event: TransitionEvent): void {
      if (event.target === screen && event.propertyName === 'opacity') end()
    }

    function end(): void {
      clearTimeout(cleanup)
      screen.removeEventListener('transitionend', onTransitionEnd)
      remove()
    }
  }

  function remove(): void {
    screen.remove()
    document.documentElement.removeAttribute('data-studio-boot')
  }

  return {
    pending,
    report: (milestone: StartupMilestone) => update(PROGRESS[milestone]),
    finish,
    fail: () => {
      if (pending()) document.dispatchEvent(new Event('studio:boot-failed'))
    },
  }
}
