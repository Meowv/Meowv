/**
 * API 错误体。
 *
 * MeowvOS 端点使用 `{ error, code, request_id, details }`，v1 问题详情使用
 * `{ title, status, code, detail, traceId, errors }`，chat 风格使用 `{ code, message }`。
 * 按优先级归一化，调用方只看 {@link ApiError.code}。
 * 其他字段（如 409 布局冲突的 `current`）保留在 {@link ApiError} 的 `body` 上。
 */
interface ApiErrorDetail {
  field: string
  message: string
}

export interface ApiErrorBody {
  error?: string
  message?: string
  title?: string
  detail?: string
  code?: string
  request_id?: string
  traceId?: string
  errors?: ApiErrorDetail[]
  details?: ApiErrorDetail[]
  [key: string]: unknown
}

/** 所有非 2xx 响应与传输失败的异常类型。 */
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

  /** 传输失败（状态码 0）为 true，调用方可重试。 */
  get isNetworkError(): boolean {
    return this.status === 0
  }
}

/** 从两种错误体中提取可读消息。 */
function apiErrorMessage(body: unknown, fallback: string): string {
  if (typeof body !== 'object' || body === null) return fallback
  const candidate = body as ApiErrorBody
  if (typeof candidate.error === 'string' && candidate.error !== '') return candidate.error
  if (typeof candidate.message === 'string' && candidate.message !== '') return candidate.message
  if (typeof candidate.detail === 'string' && candidate.detail !== '') return candidate.detail
  if (typeof candidate.title === 'string' && candidate.title !== '') return candidate.title
  return fallback
}

export { apiErrorMessage }
