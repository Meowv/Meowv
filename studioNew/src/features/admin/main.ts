import { createApp } from 'vue'
import { ApiClient, resolveApiBaseUrl, setApiClient } from '@/core/api'
import AdminApp from './AdminApp.vue'
import './admin.css'

/**
 * Admin entry point. Built as its own HTML entry (`admin.html`) so the dashboard is never bundled
 * into the desktop chunk and can be served behind stricter routing rules.
 *
 * This entry deliberately does not run the desktop bootstrap: it installs its own ApiClient that
 * reads the admin token directly from sessionStorage. `onUnauthorized` drops that token so a 401
 * can never leave the shell looking signed in.
 */
const TOKEN_KEY = 'studio:admin-token'

setApiClient(
  new ApiClient({
    baseUrl: resolveApiBaseUrl(import.meta.env.VITE_API_URL, window.location),
    getToken: () => sessionStorage.getItem(TOKEN_KEY),
    onUnauthorized: () => sessionStorage.removeItem(TOKEN_KEY),
  }),
)

createApp(AdminApp).mount('#admin-app')
