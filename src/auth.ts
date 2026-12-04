import { createClient } from '@supabase/supabase-js'
export type CloudConfig = { url: string; key: string }
export const setupKey = 'english-loop-cloud'
export const currentKey = 'english-loop-last-account'
const env = import.meta.env
export function validateCloud(config: CloudConfig) {
  try {
    const url = new URL(config.url.trim())
    const local = ['127.0.0.1', 'localhost'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol)
    const hosted = url.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname)
    if ((!local && !hosted) || url.pathname !== '/' || url.search || url.hash || url.username || url.password) return null
    const key = config.key.trim()
    if (/^sb_publishable_[\w-]+$/.test(key)) return { url: url.origin, key }
    if (!/^eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+$/.test(key)) return null
    const claims = JSON.parse(atob(key.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')))
    return claims.role === 'anon' ? { url: url.origin, key } : null
  } catch { return null }
}
export function loadCloud() {
  if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_PUBLISHABLE_KEY) return validateCloud({ url: env.VITE_SUPABASE_URL, key: env.VITE_SUPABASE_PUBLISHABLE_KEY })
  try { return validateCloud(JSON.parse(localStorage.getItem(setupKey) || 'null')) } catch { return null }
}
export function newClient(config: CloudConfig) {
  return createClient(config.url, config.key, { auth: {
    storageKey: 'english-loop-auth:' + config.url, flowType: 'implicit',
    autoRefreshToken: true, persistSession: true, detectSessionInUrl: true,
  } })
}
export function redirectUrl() {
  return new URL(import.meta.env.BASE_URL, location.origin).href
}
