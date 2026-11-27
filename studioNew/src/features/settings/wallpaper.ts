const LOAD_TIMEOUT_MS = 8_000

export function canDisplayWallpaper(source: string, signal: AbortSignal): Promise<boolean> {
  if (signal.aborted) return Promise.resolve(false)
  return new Promise((resolve) => {
    const image = new Image()
    image.referrerPolicy = 'no-referrer'
    const cancel = () => finish(false)
    const timeout = setTimeout(cancel, LOAD_TIMEOUT_MS)

    function finish(usable: boolean): void {
      clearTimeout(timeout)
      image.onload = image.onerror = null
      signal.removeEventListener('abort', cancel)
      if (!usable) image.removeAttribute('src')
      resolve(usable)
    }

    signal.addEventListener('abort', cancel, { once: true })
    image.onload = () => finish(image.naturalWidth > 0 && image.naturalHeight > 0)
    image.onerror = cancel
    image.src = source
  })
}
