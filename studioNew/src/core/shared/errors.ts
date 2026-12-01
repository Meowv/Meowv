import { ApiError } from '@/core/api/errors'

/** 把任意抛出的值转换为简短、面向用户的消息。 */
export function readableError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  if (error instanceof DOMException && error.name === 'AbortError') return '已取消本次操作。'
  if (error instanceof Error) return error.message
  return '操作未完成，请重试。'
}
