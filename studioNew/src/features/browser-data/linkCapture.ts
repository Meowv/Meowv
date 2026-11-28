import { isAllowedLinkUrl } from '@/features/desktop/utils/urlPolicy'

export interface CapturedLink {
  title: string
  url: string
}

interface PendingCapture extends CapturedLink {
  expiresAt: number
}

const KEY = 'studio:pending-link-capture'
const EXPIRES_AFTER_MS = 2 * 60 * 1000

export function normalizeCapture(tab: { url?: string; title?: string } | null): CapturedLink | null {
  if (!isAllowedLinkUrl(tab?.url) || tab.url.length > 4096) return null
  const url = new URL(tab.url)
  if (url.username || url.password) return null
  return { url: url.href, title: tab.title?.trim().slice(0, 200) || url.hostname }
}

export function storeLinkCapture(storage: Storage, link: CapturedLink): string {
  const id = crypto.randomUUID()
  const draft: PendingCapture = { ...link, expiresAt: Date.now() + EXPIRES_AFTER_MS }
  storage.setItem(KEY, JSON.stringify({ ...draft, id }))
  return id
}

/** The popup and workbench share only the pending draft. The URL carries an opaque ticket. */
export function takeLinkCapture(storage: Storage, id: string): CapturedLink | null {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return null
  try {
    const raw = storage.getItem(KEY)
    if (!raw) return null
    const draft: Partial<PendingCapture> & { id?: string } = JSON.parse(raw)
    if (draft.id !== id) return null
    storage.removeItem(KEY)
    return Number.isFinite(draft.expiresAt) && draft.expiresAt! > Date.now()
      ? normalizeCapture(draft)
      : null
  } catch {
    return null
  }
}
