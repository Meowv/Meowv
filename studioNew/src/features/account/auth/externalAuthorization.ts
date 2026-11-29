import type { ExternalAuthorization } from '@/core/api'

const KEY = 'studio:external-authorization'
const TOKEN = /^[a-f0-9]{64}$/
interface PendingAuthorization { state: string; proof: string; bind: boolean }

export function beginExternalAuthorization(result: ExternalAuthorization, bind: boolean): void {
  if (!TOKEN.test(result.state) || !TOKEN.test(result.proof)) throw new Error('Invalid authorization')
  const target = new URL(result.authorizationUrl)
  if (target.protocol !== 'https:' || target.username || target.password) throw new Error('Invalid authorization URL')
  sessionStorage.setItem(KEY, JSON.stringify({ state: result.state, proof: result.proof, bind }))
  window.location.assign(target.href)
}

export function takeExternalAuthorization(state: unknown): PendingAuthorization | null {
  if (typeof state !== 'string' || !TOKEN.test(state)) return null
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    const pending: Partial<PendingAuthorization> = JSON.parse(raw)
    if (pending.state !== state || typeof pending.proof !== 'string' || !TOKEN.test(pending.proof) ||
        typeof pending.bind !== 'boolean') return null
    sessionStorage.removeItem(KEY)
    return { state, proof: pending.proof, bind: pending.bind }
  } catch {
    return null
  }
}
