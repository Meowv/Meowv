import { ApiError } from '@/core/api/errors'

/** Converts an unknown thrown value into a short, user-facing message. */
export function readableError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof DOMException && error.name === 'AbortError') return '已取消本次操作。'
  if (error instanceof Error) return error.message
  return '操作未完成，请重试。'
}
