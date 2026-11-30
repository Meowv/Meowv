import { ApiError, apiErrorMessage, type ApiErrorBody } from './errors'

/** Studio API prefix. Kept here so call sites never hardcode backend paths. */
const STUDIO_API_PATH = '/api/studio'

interface ApiClientOptions {
  /** Absolute or same-origin base, e.g. `https://host/api/studio` or `/api/studio`. */
  baseUrl: string
  /** Returns the current bearer token, or `null` when signed out. */
  getToken?: () => string | null
  /** Invoked when the current bearer session is rejected. */
  onUnauthorized?: () => void
  /** Per-request timeout in milliseconds. */
  timeoutMs?: number
  /** Injectable for tests; defaults to global `fetch`. */
  fetchImpl?: typeof fetch
}

interface RequestOptions {
  /** Extra headers merged over the defaults. */
  headers?: Record<string, string>
  /** Skip the Authorization header even when a token exists (login, register, health). */
  anonymous?: boolean
  signal?: AbortSignal
  /**
   * Replace the client base for this request. The health probe lives at `/api/health`, outside
   * the Studio prefix, so it calls with a base derived from {@link originOfBase}.
   */
  baseOverride?: string
}

interface ApiResponse<T> {
  data: T
  status: number
  requestId: string | null
}

const DEFAULT_TIMEOUT_MS = 15_000

/**
 * Process-wide client used by stores, which cannot use `inject`.
 * Set once in `bootstrap()`; tests may install a fake.
 */
let defaultClient: ApiClient | null = null

export function setApiClient(client: ApiClient | null): void {
  defaultClient = client
}

export function getApiClient(): ApiClient {
  if (!defaultClient) {
    throw new Error('API client has not been initialised. Call bootstrap() first.')
  }
  return defaultClient
}

/**
 * Resolves the Studio API base for a pure-Web runtime.
 *
 * - explicit config wins (a trailing `/api/studio` is not duplicated);
 * - otherwise same-origin: `${origin}/api/studio`.
 * There is no extension branch: a Web page always has an origin (or a relative path in tests).
 */
export function resolveApiBaseUrl(configured?: string, location?: { origin: string }): string {
  const explicit = (configured ?? '').trim()
  if (explicit !== '') {
    return stripTrailingSlash(
      /\/api\/studio\/?$/.test(explicit) ? explicit : `${explicit.replace(/\/$/, '')}${STUDIO_API_PATH}`,
    )
  }
  return stripTrailingSlash(`${location?.origin ?? ''}${STUDIO_API_PATH}`)
}

/** Strips the Studio suffix so `/api/health` can be requested at the same origin/host. */
function originOfBase(base: string): string {
  return stripTrailingSlash(base).replace(/\/api\/studio\/?$/, '')
}

export { originOfBase }

function stripTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value
}

export class ApiClient {
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly fetchImpl: typeof fetch

  constructor(private readonly options: ApiClientOptions) {
    this.baseUrl = stripTrailingSlash(options.baseUrl)
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis)
  }

  get base(): string {
    return this.baseUrl
  }

  /** Escape hatch for bodies on non-POST methods (DELETE with a confirmation payload). */
  send<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<ApiResponse<T>> {
    return this.request<T>(method, path, body, options)
  }

  get<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('GET', path, undefined, options)
  }

  getBlob(path: string, options: RequestOptions = {}): Promise<ApiResponse<Blob>> {
    return this.request<Blob>(
      'GET',
      path,
      undefined,
      {
        ...options,
        headers: { Accept: 'image/*, application/json', ...options.headers },
      },
      true,
    )
  }

  post<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('POST', path, body, options)
  }

  put<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('PUT', path, body, options)
  }

  patch<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('PATCH', path, body, options)
  }

  delete<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('DELETE', path, undefined, options)
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown,
    options: RequestOptions,
    binary = false,
  ): Promise<ApiResponse<T>> {
    const base = options.baseOverride !== undefined ? stripTrailingSlash(options.baseOverride) : this.baseUrl
    const url = `${base}${path.startsWith('/') ? path : `/${path}`}`

    const headers: Record<string, string> = { Accept: 'application/json', ...options.headers }
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData

    if (body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json'
    }
    const token = options.anonymous ? null : this.options.getToken?.() ?? null
    if (token) headers.Authorization = `Bearer ${token}`

    // Compose the caller's signal with the timeout signal so either can abort the request.
    const timeoutController = new AbortController()
    const timer = setTimeout(() => timeoutController.abort(), this.timeoutMs)
    const composite = options.signal
      ? composeSignals([options.signal, timeoutController.signal])
      : { signal: timeoutController.signal, dispose: () => {} }
    const signal = composite.signal

    try {
      const response = await this.fetchImpl(url, {
        method,
        headers,
        body:
          body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
        signal,
      })
      const requestId = response.headers.get('X-Request-Id')

      if (
        response.status === 401 &&
        token &&
        token === this.options.getToken?.() &&
        !signal.aborted
      ) {
        this.options.onUnauthorized?.()
      }

      if (response.status === 204) {
        return { data: undefined as T, status: 204, requestId }
      }
      if (binary && response.ok) {
        return { data: (await response.blob()) as T, status: response.status, requestId }
      }

      const text = await response.text()
      const parsed = parseJson(text)

      if (!response.ok) {
        const envelope = asErrorEnvelope(parsed)
        const fallback = parsed.ok
          ? `Request failed with status ${response.status}.`
          : `Request failed with status ${response.status}. The response was not JSON.`
        throw new ApiError(
          apiErrorMessage(parsed.ok ? parsed.value : null, fallback),
          response.status,
          envelope?.code,
          envelope?.request_id ?? requestId ?? undefined,
          envelope?.details,
          parsed.ok ? parsed.value : undefined,
        )
      }

      if (!parsed.ok) {
        // A 2xx with a non-JSON body usually means an HTML fallback answered instead of the API.
        throw new ApiError(
          `Expected JSON but received: ${text.slice(0, 200)}`,
          response.status,
          'invalid_response',
          requestId ?? undefined,
        )
      }

      return { data: parsed.value as T, status: response.status, requestId }
    } catch (error) {
      if (error instanceof ApiError || options.signal?.aborted) throw error
      const reason = timeoutController.signal.aborted
        ? `Request timed out after ${this.timeoutMs} ms.`
        : 'Network request failed.'
      throw new ApiError(reason, 0, timeoutController.signal.aborted ? 'timeout' : 'network_error')
    } finally {
      clearTimeout(timer)
      composite.dispose()
    }
  }
}

type ParsedJson = { ok: true; value: unknown } | { ok: false }

function parseJson(text: string): ParsedJson {
  if (text === '') return { ok: true, value: null }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch {
    return { ok: false }
  }
}

/** Accepts both `{ error, ... }` (Studio) and `{ message, ... }` (chat) error bodies. */
function asErrorEnvelope(parsed: ParsedJson): ApiErrorBody | null {
  if (!parsed.ok || typeof parsed.value !== 'object' || parsed.value === null) return null
  const body = parsed.value as ApiErrorBody
  if (typeof body.error !== 'string' && typeof body.message !== 'string') return null
  return body
}

/** Minimal `AbortSignal.any` polyfill with deterministic listener cleanup. */
function composeSignals(signals: AbortSignal[]): { signal: AbortSignal; dispose: () => void } {
  if (typeof AbortSignal.any === 'function')
    return { signal: AbortSignal.any(signals), dispose: () => {} }

  const controller = new AbortController()
  const cleanups: Array<() => void> = []
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort()
      break
    }
    const abort = () => controller.abort()
    signal.addEventListener('abort', abort, { once: true })
    cleanups.push(() => signal.removeEventListener('abort', abort))
  }
  return {
    signal: controller.signal,
    dispose: () => {
      for (const cleanup of cleanups) cleanup()
    },
  }
}
