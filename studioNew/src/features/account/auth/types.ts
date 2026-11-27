/**
 * Wire shapes for the studio account endpoints.
 *
 * Everything is owned by the core API contract (`@/core/api/types`); re-exported here so account
 * components keep the original module surface. Envelope metadata (`expires_at`, `created_at`,
 * `email_verified`, `avatar_url`, `user_count`) is snake_case, matching the main API JSON policy.
 */

export type {
  AuthCapabilities,
  AuthSession,
  Preferences,
  RegisterOutcome,
  SessionInfo,
  UserProfile,
} from '@/core/api/types'
