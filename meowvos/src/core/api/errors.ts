/** API 的 Problem Details 响应，以及本地网络错误。 */
interface ApiErrorDetail {
  field: string;
  message: string;
}

export interface ApiErrorBody {
  type?: string;
  title?: string;
  status?: number;
  code?: string;
  traceId?: string;
  errors?: ApiErrorDetail[];
  /** 布局或偏好发生版本冲突时的当前服务端数据。 */
  current?: unknown;
}

/** 所有非 2xx 响应与传输失败的异常类型。 */
export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly details?: ApiErrorDetail[];
  readonly body?: unknown;

  constructor(
    message: string,
    status: number,
    code?: string,
    requestId?: string,
    details?: ApiErrorDetail[],
    body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.details = details;
    this.body = body;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

/** 从问题详情提取可读消息。 */
export function apiErrorMessage(body: unknown, fallback: string): string {
  if (typeof body !== 'object' || body === null) return fallback;
  const title = (body as ApiErrorBody).title;
  return typeof title === 'string' && title !== '' ? title : fallback;
}
