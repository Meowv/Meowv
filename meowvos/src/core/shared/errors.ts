import { ApiError } from '@/core/api/errors';

/** 面向用户的消息由错误码决定，原始异常留给诊断。 */
export function readableError(error: unknown, t: (key: string) => string): string {
  // 旧会话的迟到响应已被丢弃，不需要向用户解释。
  if (error instanceof Error && error.name === 'StaleSessionError') return '';
  if (error instanceof ApiError && error.code) {
    const key = `error.api.${error.code}`;
    const message = t(key);
    if (message !== key) return message;
  }
  if (error instanceof DOMException && error.name === 'AbortError') return t('common.aborted');
  return t('common.operationFailed');
}
