import type { FeatureApp } from '@/app/registry'
import { useAuthStore } from './stores/auth'
import { authWindowRect, profileWindowRect } from '@/shared/windows/geometry'

/**
 * 账号功能：密码登录、邮箱验证、个人资料与会话。
 *
 * 登录与个人资料以窗口形式打开。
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
  // 凭据由 bootstrap 在首次绘制前绑定到匿名命名空间并完成恢复；
  // 本功能只负责 store 与路由。
  routes: [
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
