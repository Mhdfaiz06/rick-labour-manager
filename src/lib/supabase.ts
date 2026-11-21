import { createClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** True when the build has Supabase settings (false in a fresh checkout without .env.local). */
export const isConfigured = Boolean(url && anonKey)

export const supabase = createClient<Database>(url || 'http://localhost:54321', anonKey || 'missing-anon-key', {
  auth: {
    persistSession: true, // stay signed in on this device until "Sign out"
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storageKey: 'rick.auth',
  },
})
