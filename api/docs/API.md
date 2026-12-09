# Meowv API v1 契约

当前服务统一使用本文的 v1 路径，两个 HTML 页面分别位于 `/setup` 和 `/docs`。

## 通用约定

- Base URL：同源时为空；开发环境由前端代理指向 `http://127.0.0.1:5000`。
- 实现状态：v1 使用按功能注册的 Minimal API 与 Chat SignalR 端点。运行时路径、摘要和认证要求可通过 `GET /api/v1/system/docs` 查询。
- 机器接口前缀统一为 `/api/v1`；页面接口为 `/setup`、`/docs`。
- JSON Content-Type 为 `application/json; charset=utf-8`。
- HTTP 错误使用 `application/problem+json`；模块健康检查仍以诊断状态响应。
- 时间字段统一 ISO-8601 UTC 字符串；Unix 毫秒仅用于外部协议适配层。
- 所有集合资源使用复数名词；非 CRUD 动作用独立资源或动作后缀。
- 路径中的 `{id}` 均为字符串；GUID 需符合标准格式；ID 无效返回 `validation_error`。
- 写请求 Body 为空或字段缺失时返回 `validation_error`；未知字段忽略。
- 所有 `/api/v1` 端点必须声明认证级别：`anonymous`、`access_code`、`management`、`os_session`、`device_token`、`chat_guest`、`playback_ticket`。
- 管理令牌只走请求头 `X-Api-Bootstrap-Token`；通用授权码只走 `Authorization: Bearer <accessCode>`。
- 摄像头播放票据是媒体资源路径的一部分。访问授权码和管理密钥通过请求头发送。

## 错误结构

```json
{
  "type": "urn:meowv:error:validation-error",
  "title": "请求参数无效。",
  "status": 400,
  "code": "validation_error",
  "traceId": "0af7651916cd43dd8448eb211c80319c"
}
```

`code` 是稳定机器码，`traceId` 与 `X-Request-Id` 相同。字段错误可附带 `errors`，版本冲突附带 `current`，两者仅在需要时出现。

稳定错误码：

| code | 状态码 | 含义 |
|---|---:|---|
| `validation_error` | 400 | 参数、格式或字段校验失败 |
| `unauthorized` | 401 | 缺少或无效凭据 |
| `forbidden` | 403 | 凭据有效但权限不足 |
| `not_found` | 404 | 资源不存在 |
| `conflict` | 409 | 通用业务冲突 |
| `revision_conflict` | 409 | `If-Match` 与当前 revision 不一致 |
| `payload_too_large` | 413 | 请求体过大 |
| `rate_limited` | 429 | 触发限流；响应带 `Retry-After` |
| `module_unavailable` | 503 | 模块禁用或未就绪 |
| `upstream_unavailable` | 502 | 上游服务不可用 |
| `invalid_code` | 400 | 验证码无效或过期 |
| `device_reapproval_required` | 409 | 设备需重新审批 |
| `access_code_unauthorized` | 401 | 通用授权码无效 |
| `playback_ticket_invalid` | 410 | 播放票据无效或过期 |

## 通用响应头

| 响应头 | 使用场景 |
|---|---|
| `ETag` | 布局、偏好等有 revision 的资源 |
| `Retry-After` | 429 |
| `Cache-Control: no-store` | setup、管理接口、授权码接口、媒体票据 |
| `X-Request-Id` | 所有错误和所有写操作；前端读取此字段作为 `traceId` |
| `X-Content-Type-Options: nosniff` | 文件类响应 |

## 通用查询参数

| 参数 | 适用 | 说明 |
|---|---|---|
| `limit` | 列表 | 单页条数；默认与上限按端点定义 |
| `cursor` | 列表 | 游标分页；不传表示从头开始 |
| `q` | 搜索 | 搜索词 |
| `lang` | 天气 | `zh` 或 `en` |
| `unit` | 天气 | `C` 或 `F` |
| `revision` | 媒体 | 内容版本校验 |

---

# 1. 控制面

## 1.1 页面

| 路径 | 方法 | 认证 | 说明 |
|---|---|---|---|
| `/setup` | GET | anonymous | 统一初始化页面；HTML；`Cache-Control: no-store` |
| `/docs` | GET | anonymous | 接口文档页面；HTML |

## 1.2 系统

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/system/health/live` | GET | anonymous | 无 | `{ status: "healthy" }` |
| `/api/v1/system/health/ready` | GET | anonymous | 无 | `{ status, modules: [{ name, status }] }`；宿主停止或未完成启动时为 503 |
| `/api/v1/system/modules` | GET | anonymous | 无 | `[{ name, description, status, endpoints: [{ path, methods, description, authorization }] }]` |
| `/api/v1/system/docs` | GET | anonymous | 无 | 同上，供 `/docs` 页面消费 |

## 1.3 授权码

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/setup/access-code` | POST | management | 无 Body | `{ accessCode: string \| null }`；首次返回明文，已存在返回 `null` |
| `/api/v1/setup/access-code/rotate` | POST | management | 无 Body | `{ accessCode: string }`；旧码立即失效 |

错误：`unauthorized`、`validation_error`、`rate_limited`。

---

# 2. OS.Setup

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/os/setup/stats` | GET | management | 无 | `{ users, sessions, layouts, preferences, databaseBytes }` |

此接口保留给 `/setup` 使用，不参与 MeowvOS 前端主流程。

# 3. OS.Identity

认证：除登录相关端点外均为 `os_session`。Cookie 名 `__Secure-meowvos_session`，路径 `/api`，`HttpOnly`、`Secure`、`SameSite=Lax`。

## 2.1 邮箱与挑战

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/os/identity/email-challenges` | POST | anonymous | Body：`{ email: string }` | 202 `{ challengeId, expiresIn, resendAfter }` |
| `/api/v1/os/identity/sessions` | POST | anonymous | Body：`{ challengeId, code }` | `{ id, email, avatarRevision, hasCustomAvatar }` + Set-Cookie |
| `/api/v1/os/identity/sessions/current` | DELETE | os_session | 无 | 204 |
| `/api/v1/os/identity/users/me` | GET | os_session | 无 | `{ id, email, avatarRevision, hasCustomAvatar }` |
| `/api/v1/os/identity/users/me/avatar` | GET | os_session | 无 | `image/png`；`Cache-Control: private, no-store` |
| `/api/v1/os/identity/users/me/avatar` | PUT | os_session | multipart：`file` | 204 |
| `/api/v1/os/identity/users/me/avatar` | DELETE | os_session | 无 | 204 |
| `/api/v1/os/identity/users/me/account-deletion-challenges` | POST | os_session | 无 | 202 `{ challengeId, expiresIn, resendAfter }` |
| `/api/v1/os/identity/users/me` | DELETE | os_session | Body：`{ challengeId, code }` | 204；清除 Cookie |

错误：`invalid_code`、`validation_error`、`rate_limited`、`unauthorized`、`not_found`。

---

# 4. OS.Workspace

认证为 `os_session`。背景选择保存在偏好字段中。

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/os/workspace/layouts/current` | GET | os_session | 无 | `{ layout, revision, updated_at, exists }` + `ETag: "layout-N"` |
| `/api/v1/os/workspace/layouts/current` | PUT | os_session | Header：`If-Match`；Body：`{ layout }` | `{ layout, revision, updated_at, exists }` + `ETag` |
| `/api/v1/os/workspace/preferences/current` | GET | os_session | 无 | `{ preferences, revision, updated_at }` + `ETag: "preferences-N"` |
| `/api/v1/os/workspace/preferences/current` | PUT | os_session | Header：`If-Match`；Body：`{ preferences }` | `{ preferences, revision, updated_at }` + `ETag` |

错误：`revision_conflict`、`validation_error`、`unauthorized`、`payload_too_large`。

---

# 5. OS.Catalog

认证：anonymous。目录读取允许 `public, max-age=0, must-revalidate`；favicon 按命中情况缓存。

| 路径 | 方法 | 请求 | 成功响应 |
|---|---|---|---|
| `/api/v1/os/catalog/categories` | GET | 无 | `{ categories: [{ id, name, icon, sort_order, site_count }] }` |
| `/api/v1/os/catalog/categories/{id}/sites` | GET | 无 | `{ sites: [{ id, title, url, icon, description, sort_order }] }` |
| `/api/v1/os/catalog/sites/search` | GET | `q`、`limit`（≤100） | `{ results: [{ id, category_id, category_name, category_icon, title, url, icon, description, sort_order }] }` |
| `/api/v1/os/catalog/favicons` | GET | `url`、`size`（16–256） | `image/*`；失败 404 |

错误：`validation_error`、`not_found`、`rate_limited`。

---

# 6. OS 外部内容

认证：anonymous。上游失败返回 `upstream_unavailable`；缓存过期时允许返回 `stale: true`。

| 路径 | 方法 | 请求 | 成功响应 |
|---|---|---|---|
| `/api/v1/os/weather/locations` | GET | `q`（2–40）、`lang` | `{ items: [{ name, latitude, longitude, countryCode?, timezone, utcOffsetSeconds, source }] }` |
| `/api/v1/os/weather` | GET | `lang`、`unit`、`city?` 或 `latitude/longitude/name/countryCode` | `{ schemaVersion?, city, temperature, unit, condition, icon, weatherCode?, isDay?, humidity?, windSpeed?, windSpeedUnit?, windDirection?, precipitation?, feelsLike?, low?, high?, windGusts?, surfacePressure?, seaLevelPressure?, visibility?, dewPoint?, cloudCover?, location?, hourly?, daily?, airQuality?, fetchedAt?, updatedAt, stale }` |
| `/api/v1/os/trending/weibo` | GET | 无 | `{ items: [{ title, url, rank?, heat?, tag? }], updatedAt, stale }` |
| `/api/v1/os/wallpapers/bing` | GET | 无 | `{ url, date, fetchedAt }` |

错误：`validation_error`、`not_found`、`upstream_unavailable`、`rate_limited`。

---

# 7. Music

## 7.1 设备与管理

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/music/health` | GET | anonymous | 无 | `{ status, enabledProviderCount, configVersion }` |
| `/api/v1/music/devices/registrations` | POST | anonymous | Body：`{ installationId, publicKey, model, osVersion }` | `{ installationId, deviceCode, status, encryptedToken? }` |
| `/api/v1/music/devices/{installationId}/status` | GET | anonymous | 无 | `{ installationId, deviceCode, status, encryptedToken? }` |
| `/api/v1/music/admin/devices` | GET | management | 无 | `[{ installationId, deviceId, deviceCode, model, osVersion, status, createdAt, activatedAt, lastSeen, revokedAt, keyFingerprint }]` |
| `/api/v1/music/admin/devices/{deviceId}/activation` | POST | management | 无 | `{ installationId, deviceId, deviceCode, status }` |
| `/api/v1/music/admin/devices/{deviceId}` | DELETE | management | 无 | 204 |
| `/api/v1/music/admin/devices/{deviceId}/record` | DELETE | management | 无 | 204 |
| `/api/v1/music/admin/charts/refresh` | POST | management | 无 | `{ chart, period, sources, items, partial, warnings }` |

## 7.2 曲库与推荐

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/music/catalog/providers` | GET | device_token | 无 | `{ providers: [{ id, name, status, capabilities, canPlay }] }` |
| `/api/v1/music/catalog/search` | GET | device_token | `q`、`limit`、`cursor` | `{ items: [Track], nextCursor, partial, warnings }` |
| `/api/v1/music/catalog/charts/daily` | GET | device_token | 无 | `{ chart, period, sources, items, partial, warnings }` |
| `/api/v1/music/recommendations` | GET | device_token | 无 | `{ items: [Track], nextCursor, strategy, generatedAt, partial, warnings?, discoveryTrackIds? }` |
| `/api/v1/music/recommendations/candidates` | GET | device_token | `limit`、`cursor` | `{ items: [Track], nextCursor, strategy, generatedAt, partial, warnings?, discoveryTrackIds? }` |
| `/api/v1/music/recommendations/radio` | GET | device_token | 无 | `{ items: [Track], nextCursor, strategy, generatedAt, partial, warnings?, discoveryTrackIds? }` |
| `/api/v1/music/lyrics` | GET | device_token | `trackId`、`providerId?` | `{ trackId, providerId, lrc }` |
| `/api/v1/music/tracks/resolve` | POST | device_token | Body：`{ trackId, preferredProviderId?, quality?, excludedProviderId? }` | `{ trackId, providerId, sourceTrackId, confidence, audio }` |

## 7.3 QQ 管理

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/music/admin/qq/session` | GET | management | 无 | `{ status, attempt, devices, canLogin, configurationIssue? }` |
| `/api/v1/music/admin/qq/login` | POST | management | 无 | `202 { id, status, qrReady, expiresAt }` |
| `/api/v1/music/admin/qq/login/{id}/qr` | GET | management | 无 | `image/png` |
| `/api/v1/music/admin/qq/login/{id}` | DELETE | management | 无 | 204 |
| `/api/v1/music/admin/qq/session` | DELETE | management | 无 | 204 |
| `/api/v1/music/admin/qq/devices/{id}` | PUT | management | Body：`{ enabled: boolean }` | 204 |

错误：`device_reapproval_required`、`unauthorized`、`upstream_unavailable`、`rate_limited`、`validation_error`。

---

# 8. Camera

设备接口认证为 `access_code`；管理接口为 `management`；播放为 `playback_ticket`。

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/camera/health` | GET | anonymous | 无 | `{ status, message }`；未就绪时返回 503 与相同结构 |
| `/api/v1/camera/devices` | GET | access_code | 无 | `[{ deviceFingerprint, model, displayName, isOnline }]` |
| `/api/v1/camera/playback-sessions` | POST | access_code | Body：`{ deviceFingerprint: string }` | `{ playlistUrl: string, status: string, statusUrl: string, audioAvailable: boolean }` |
| `/api/v1/camera/playback-sessions/{ticket}/status` | GET | playback_ticket | 无 | `{ status: string, error: string 或 null, audioAvailable: boolean }` |
| `/api/v1/camera/playback-sessions/{ticket}/master.m3u8` | GET | playback_ticket | 无 | `application/vnd.apple.mpegurl` |
| `/api/v1/camera/playback-sessions/{ticket}/segments/{name}` | GET | playback_ticket | 无 | `video/mp2t` |
| `/api/v1/camera/devices/{fingerprint}/ptz` | POST | access_code | Body：`{ direction }`，值为 `left`、`right`、`up` 或 `down` | `{ status: "sent" }` |
| `/api/v1/camera/admin/session` | GET | management | 无 | `CameraAccountState` |
| `/api/v1/camera/admin/session` | DELETE | management | 无 | 204 |
| `/api/v1/camera/admin/session/login` | POST | management | Body：`{ username, password, region? }` | `CameraAccountState`；需要验证码时返回 202 |
| `/api/v1/camera/admin/session/{attemptId}/verify` | POST | management | Body：`{ code }` | `CameraAccountState` |

创建播放会话时传入设备列表的 `deviceFingerprint`。用返回的 `statusUrl` 查询准备情况，再用 `playlistUrl` 播放。两条地址已包含播放票据，可以按 API 的来源解析同源路径。票据失效后，状态接口返回 404，HLS 清单与分片返回 410。

`CameraAccountState` 包含 `status`、`attemptId`、`verificationKind`、`verificationDestination` 和 `usedCachedSession`。`status` 为 `login_required`、`verification_required` 或 `completed`，其余字段按状态取值或为 `null`。

---

# 9. Chat

REST 认证为 `chat_guest`；管理接口为 `access_code`；WebSocket 使用同一 Cookie 与 Origin 校验。

| 路径 | 方法 | 认证 | 请求 | 成功响应 |
|---|---|---|---|---|
| `/api/v1/chat/health` | GET | anonymous | 无 | `{ status }` |
| `/api/v1/chat/sessions` | POST | anonymous | Body：`{ nickname }` | `{ guest: { id, nickname, avatarSeed }, expiresAt }` + Set-Cookie |
| `/api/v1/chat/sessions/current` | GET | chat_guest | 无 | `{ guest: { id, nickname, avatarSeed }, expiresAt }` |
| `/api/v1/chat/sessions/current` | DELETE | chat_guest | 无 | 204 |
| `/api/v1/chat/messages` | GET | chat_guest | `beforeId` 或 `afterId`、`limit` | `{ items: [ChatMessage], hasMore, nextCursor }` |
| `/api/v1/chat/messages/{id}/context` | GET | chat_guest | 无 | `{ items: [ChatMessage], hasMoreBefore, hasMoreAfter }` |
| `/api/v1/chat/participants` | GET | chat_guest | 无 | `[{ id, nickname, avatarSeed, online }]` |
| `/api/v1/chat/status` | GET | chat_guest | 无 | `{ onlineUsers, serverTime, messageCleanupEnabled, retentionDays, maxMessageChars, maxMessageBytes }` |
| `/api/v1/chat/hub` | WebSocket | chat_guest | `SendMessage(clientMessageId, content, replyToId?, mentions[])` | 事件：`message.created`、`message.deleted`、`message.restored`、`presence.changed` |
| `/api/v1/chat/admin/session` | GET | access_code | 无 | 204 |
| `/api/v1/chat/admin/messages/{id}` | DELETE | access_code | `permanent?: boolean` | 204 |
| `/api/v1/chat/admin/messages/{id}/restore` | POST | access_code | 无 | `ChatMessage` |

`ChatMessage` 字段：`id`（字符串）、`clientMessageId`、`guestId`、`nickname`、`avatarSeed`、`content`（Markdown 原文）、`createdAt`、`deleted`、`revision`、`reply?`、`mentions?`。

错误：`validation_error`、`unauthorized`、`rate_limited`、`not_found`、`conflict`、`module_unavailable`。

---

# 10. 前端接入约束

- 所有请求集中在 endpoints 模块，使用本文的路径与方法。
- 前端只按 `problem.code` 做错误分支，不按 `title` 文案判断。
- 聊天发送使用稳定的 `clientMessageId`，重试时复用同一值。
- `ETag` / `If-Match` 必须由前端原样回传，禁止自行拼 revision。
- WebSocket 与 REST 共用同一 guest Cookie；前端不得手写 Cookie。
- 图片、HLS、favicon 等二进制响应不走 JSON 解析分支。
- MeowvOS 写请求与网页同源，并携带当前会话 Cookie。
