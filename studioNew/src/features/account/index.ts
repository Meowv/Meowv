import type { FeatureApp } from '@/app/registry'
import { useAuthStore } from './stores/auth'
import { authWindowRect, profileWindowRect } from '@/shared/windows/geometry'

/**
 * Account feature: password auth, email verification, profile and sessions.
 *
 * Sign-in and profile are opened as windows. Provider redirects use a separate return route.
 */
export const accountFeature: FeatureApp = {
  id: 'account',
  windows: [
    {
      id: 'auth',
      load: () => import('./auth/AuthModal.vue'),
      placement: { initialRect: authWindowRect, compact: true },
      titleKey: (tab) => tab === 'register' ? 'auth.registerTab' : tab === 'forgot' ? 'auth.forgotTitle' : 'auth.loginTab',
      props: (t, tab) => ({ t, initialTab: tab }),
    },
    {
      id: 'profile',
      load: () => import('./auth/ProfileModal.vue'),
      placement: { initialRect: profileWindowRect, compact: true },
      titleKey: 'profile.title',
      props: (t) => ({ t }),
    },
  ],
  // Credentials are bound and hydrated by bootstrap in the anonymous namespace before the first
  // paint; this feature only owns the store and the routes.
  routes: [
    {
      path: '/oauth-return',
      name: 'oauth-return',
      component: () => import('./pages/OAuthReturn.vue'),
      meta: { titleKey: 'auth.external.title' },
    },
    {
      path: '/verify-email',
      name: 'verify-email',
      component: () => import('./pages/VerifyEmail.vue'),
      meta: { titleKey: 'auth.verifyTitle' },
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: () => import('./pages/ResetPassword.vue'),
      meta: { titleKey: 'auth.resetTitle' },
    },
  ],
}

export { useAuthStore }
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
