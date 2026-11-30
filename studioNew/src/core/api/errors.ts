/**
 * API error body.
 *
 * Studio endpoints use `{ error, code, request_id, details }`; the main project's chat style uses
 * `{ code, message }`. Both shapes are accepted so a backend migration cannot silently drop the
 * actionable message. Additional fields (e.g. `current` on a 409 layout conflict) remain on the
 * raw `body` attached to {@link ApiError}.
 */
interface ApiErrorDetail {
  field: string
  message: string
}

export interface ApiErrorBody {
  error?: string
  message?: string
  code?: string
  request_id?: string
  details?: ApiErrorDetail[]
  [key: string]: unknown
}

/** Thrown for every non-2xx response or transport failure. */
export class ApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly requestId?: string
  readonly details?: ApiErrorDetail[]
  readonly body?: unknown

  constructor(
    message: string,
    status: number,
    code?: string,
    requestId?: string,
    details?: ApiErrorDetail[],
    body?: unknown,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.requestId = requestId
    this.details = details
    this.body = body
  }

  /** True for transport failures (status 0), which callers may retry. */
  get isNetworkError(): boolean {
    return this.status === 0
  }
}

/** Reads a human-readable message from either error-body dialect. */
function apiErrorMessage(body: unknown, fallback: string): string {
  if (typeof body !== 'object' || body === null) return fallback
  const candidate = body as ApiErrorBody
  if (typeof candidate.error === 'string' && candidate.error !== '') return candidate.error
  if (typeof candidate.message === 'string' && candidate.message !== '') return candidate.message
  return fallback
}

export { apiErrorMessage }
