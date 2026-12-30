import { ApiError, apiErrorMessage, type ApiErrorBody } from './errors';

/** 平台 API 前缀集中在此，避免调用点硬编码后端路径；模块路径由 `endpoints.ts` 追加。 */
const MEOWV_API_PATH = '/api/v1';

interface ApiClientOptions {
  /** 绝对地址或同源地址，如 `https://host/api/v1` 或 `/api/v1`。 */
  baseUrl: string;
  /** 请求发起时的会话代数，避免旧响应影响新会话。 */
  getSessionGeneration?: () => number | null;
  getUserId?: () => string | null;
  /** 当前会话被拒绝时调用。 */
  onUnauthorized?: () => void;
  /** 单请求超时时间（毫秒）。 */
  timeoutMs?: number;
  /** 可注入以供测试；默认使用全局 `fetch`。 */
  fetchImpl?: typeof fetch;
}

/** 认证模式：决定是否携带会话、是否因 401 清除账户、是否丢弃旧会话响应。 */
type AuthMode = 'anonymous' | 'optional' | 'required';

interface RequestOptions {
  /** 覆盖默认请求头。 */
  headers?: Record<string, string>;
  /** 默认 `required`：携带会话，401 清除账户，并丢弃属于旧账户的迟到响应。 */
  mode?: AuthMode;
  /** 显式接收服务端 Cookie，仅登录请求使用；不影响认证模式。 */
  acceptSession?: boolean;
  signal?: AbortSignal;
  /**
   * 仅本次请求替换 base。健康检查在 `/api/v1/system/health/live`，位于模块前缀之外，
   * 因此使用由 {@link originOfBase} 推导出的 base。
   */
  baseOverride?: string;
}

interface ApiResponse<T> {
  data: T;
  status: number;
  requestId: string | null;
}

const DEFAULT_TIMEOUT_MS = 15_000;

/** 请求所属会话已被替换；调用方应静默丢弃结果。 */
export class StaleSessionError extends Error {
  constructor() {
    super('stale_session');
    this.name = 'StaleSessionError';
  }
}

/**
 * store 无法使用 `inject`，故使用进程级共享客户端。
 * 在 `bootstrap()` 中设置一次；测试可安装替身。
 */
let defaultClient: ApiClient | null = null;

export function setApiClient(client: ApiClient | null): void {
  defaultClient = client;
}

export function getApiClient(): ApiClient {
  if (!defaultClient) {
    throw new Error('API client has not been initialised. Call bootstrap() first.');
  }
  return defaultClient;
}

/**
 * 解析纯 Web 运行环境下的平台 API base。
 *
 * - 显式配置优先（结尾的 `/api/v1` 不会重复拼接）；
 * - 否则使用同源地址 `${origin}/api/v1`。
 * 无扩展分支：Web 页面总有 origin（测试中可为相对路径）。
 */
export function resolveApiBaseUrl(configured?: string, location?: { origin: string }): string {
  const explicit = (configured ?? '').trim();
  if (explicit !== '') {
    const normalized = explicit.replace(/\/$/, '');
    return stripTrailingSlash(
      /\/api\/v1$/.test(normalized) ? normalized : `${normalized}${MEOWV_API_PATH}`,
    );
  }
  return stripTrailingSlash(`${location?.origin ?? ''}${MEOWV_API_PATH}`);
}

/** 去掉平台 API 后缀，以便在同源/同主机请求系统接口。 */
function originOfBase(base: string): string {
  return stripTrailingSlash(base).replace(/\/api\/v1\/?$/, '');
}

export { originOfBase };

function stripTrailingSlash(value: string): string {
  return value.endsWith('/') ? value.slice(0, -1) : value;
}

export class ApiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(private readonly options: ApiClientOptions) {
    this.baseUrl = stripTrailingSlash(options.baseUrl);
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  get base(): string {
    return this.baseUrl;
  }

  /** 非 POST 方法携带请求体的口子（带确认信息的 DELETE）。 */
  send<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<ApiResponse<T>> {
    return this.request<T>(method, path, body, options);
  }

  get<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('GET', path, undefined, options);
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
    );
  }

  post<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('POST', path, body, options);
  }

  put<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('PUT', path, body, options);
  }

  patch<T>(path: string, body?: unknown, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('PATCH', path, body, options);
  }

  delete<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
    return this.request<T>('DELETE', path, undefined, options);
  }

  private async request<T>(
    method: string,
    path: string,
    body: unknown,
    options: RequestOptions,
    binary = false,
  ): Promise<ApiResponse<T>> {
    const base =
      options.baseOverride !== undefined ? stripTrailingSlash(options.baseOverride) : this.baseUrl;
    const url = `${base}${path.startsWith('/') ? path : `/${path}`}`;

    const headers: Record<string, string> = { Accept: 'application/json', ...options.headers };
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;

    if (body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json';
    }
    const mode = options.mode ?? 'required';
    const generation =
      mode === 'anonymous' ? null : (this.options.getSessionGeneration?.() ?? null);
    const userId = mode === 'anonymous' ? null : this.options.getUserId?.();
    // 仅用于识别账户切换，不是认证凭据；只发向可信 API。
    if (userId) headers['X-Meowv-User'] = userId;

    // 合并调用方的 signal 与超时 signal，任一触发即可中止请求。
    const timeoutController = new AbortController();
    const timer = setTimeout(() => timeoutController.abort(), this.timeoutMs);
    const composite = options.signal
      ? composeSignals([options.signal, timeoutController.signal])
      : { signal: timeoutController.signal, dispose: () => {} };
    const signal = composite.signal;

    try {
      const response = await this.fetchImpl(url, {
        method,
        headers,
        credentials: mode === 'anonymous' && !options.acceptSession ? 'omit' : 'same-origin',
        body:
          body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
        signal,
      });
      const requestId = response.headers.get('X-Request-Id');

      // 账户已切换：迟到的响应属于旧账户，既不能更新状态，也不应显示旧账户的错误。
      // optional 同样可能携带 VIP 投影或短期资源地址，必须按同一规则丢弃。
      if (
        mode !== 'anonymous' &&
        generation !== null &&
        generation !== this.options.getSessionGeneration?.()
      ) {
        throw new StaleSessionError();
      }

      if (
        response.status === 401 &&
        mode === 'required' &&
        generation !== null &&
        generation === this.options.getSessionGeneration?.() &&
        !signal.aborted
      ) {
        this.options.onUnauthorized?.();
      }

      if (response.status === 204) {
        return { data: undefined as T, status: 204, requestId };
      }
      if (binary && response.ok) {
        return { data: (await response.blob()) as T, status: response.status, requestId };
      }

      const text = await response.text();
      const parsed = parseJson(text);

      if (!response.ok) {
        const envelope = asErrorEnvelope(parsed);
        const fallback = parsed.ok
          ? `Request failed with status ${response.status}.`
          : `Request failed with status ${response.status}. The response was not JSON.`;
        throw new ApiError(
          apiErrorMessage(parsed.ok ? parsed.value : null, fallback),
          response.status,
          envelope?.code,
          envelope?.traceId ?? requestId ?? undefined,
          envelope?.errors,
          parsed.ok ? parsed.value : undefined,
        );
      }

      if (!parsed.ok) {
        // 2xx 但响应体非 JSON，通常是 HTML 回退页而非 API 响应。
        throw new ApiError(
          `Expected JSON but received: ${text.slice(0, 200)}`,
          response.status,
          'invalid_response',
          requestId ?? undefined,
        );
      }

      return { data: parsed.value as T, status: response.status, requestId };
    } catch (error) {
      if (
        error instanceof ApiError ||
        error instanceof StaleSessionError ||
        options.signal?.aborted
      )
        throw error;
      const reason = timeoutController.signal.aborted
        ? `Request timed out after ${this.timeoutMs} ms.`
        : 'Network request failed.';
      throw new ApiError(reason, 0, timeoutController.signal.aborted ? 'timeout' : 'network_error');
    } finally {
      clearTimeout(timer);
      composite.dispose();
    }
  }
}

type ParsedJson = { ok: true; value: unknown } | { ok: false };

function parseJson(text: string): ParsedJson {
  if (text === '') return { ok: true, value: null };
  try {
    return { ok: true, value: JSON.parse(text) };
  } catch {
    return { ok: false };
  }
}

/** 解析服务端 Problem Details。 */
function asErrorEnvelope(parsed: ParsedJson): ApiErrorBody | null {
  if (!parsed.ok || typeof parsed.value !== 'object' || parsed.value === null) return null;
  const body = parsed.value as ApiErrorBody;
  return typeof body.title === 'string' && typeof body.code === 'string' ? body : null;
}

/** 最小化 `AbortSignal.any` 兼容实现，并确保监听器被清理。 */
function composeSignals(signals: AbortSignal[]): { signal: AbortSignal; dispose: () => void } {
  if (typeof AbortSignal.any === 'function')
    return { signal: AbortSignal.any(signals), dispose: () => {} };

  const controller = new AbortController();
  const cleanups: Array<() => void> = [];
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort();
      break;
    }
    const abort = () => controller.abort();
    signal.addEventListener('abort', abort, { once: true });
    cleanups.push(() => signal.removeEventListener('abort', abort));
  }
  return {
    signal: controller.signal,
    dispose: () => {
      for (const cleanup of cleanups) cleanup();
    },
  };
}
