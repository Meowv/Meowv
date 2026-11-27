import { createApp } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import App from '@/App.vue'
import { bootstrap } from '@/app/bootstrap'
import { createAppRouter } from '@/router'
import {
  API_CLIENT_KEY,
  BOOT_RESULT_KEY,
  HYDRATION_KEY,
  SCOPED_STORAGE_KEY,
  STORAGE_KEY,
} from '@/app/keys'
import '@/shared/styles/index.css'

/**
 * Startup order is the contract: Pinia is active before bootstrap hydrates anything, bootstrap
 * completes before the first paint, and the router is attached last so a redirect cannot race
 * container setup.
 */
async function start(): Promise<void> {
  const app = createApp(App)
  const pinia = createPinia()
  app.use(pinia)
  setActivePinia(pinia)

  const boot = await bootstrap()

  app.provide(BOOT_RESULT_KEY, boot)
  app.provide(API_CLIENT_KEY, boot.api)
  app.provide(STORAGE_KEY, boot.storage)
  app.provide(SCOPED_STORAGE_KEY, boot.scopedStorage)
  app.provide(HYDRATION_KEY, boot.hydration)

  const router = createAppRouter()
  app.use(router)
  await router.isReady()

  app.mount('#app')
}

start().catch((error: unknown) => {
  console.error('[studio] bootstrap failed', error)
  const root = document.getElementById('app')
  if (root) {
    root.textContent = 'Meowv Studio 启动失败，请查看浏览器控制台。'
  }
})
