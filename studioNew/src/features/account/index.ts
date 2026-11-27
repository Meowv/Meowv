import type { FeatureApp } from '@/app/registry'
import { useAuthStore } from './stores/auth'
import AuthModal from './auth/AuthModal.vue'
import ProfileModal from './auth/ProfileModal.vue'

/**
 * Account feature: password auth, email verification, profile and sessions.
 *
 * No navigation entry — sign-in/profile are opened as windows by the desktop shell. Third-party
 * login and account binding have no new API endpoints and are deliberately absent.
 */
export const accountFeature: FeatureApp = {
  id: 'account',
  // Credentials are bound and hydrated by bootstrap in the anonymous namespace before the first
  // paint; this feature only owns the store and the routes.
  routes: [
    {
      path: '/verify-email',
      name: 'verify-email',
      component: () => import('./pages/VerifyEmail.vue'),
      meta: { title: '验证邮箱' },
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('./pages/ResetPassword.vue'),
      meta: { title: '重置密码' },
    },
  ],
}

export { useAuthStore, AuthModal, ProfileModal }
export { useAvatarBlobUrl } from './auth/useAvatarBlobUrl'
export { registrationAvailable, registrationBlock } from './auth/capabilities'
export type { RegistrationBlock } from './auth/capabilities'
export type {
  AuthCapabilities,
  AuthSession,
  Preferences,
  RegisterOutcome,
  SessionInfo,
  UserProfile,
} from './auth/types'
