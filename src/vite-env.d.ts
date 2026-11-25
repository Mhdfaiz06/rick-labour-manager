/// <reference types="vite/client" />

declare const __APP_VERSION__: string
/** This version's release notes (release-notes.json), embedded at build time. */
declare const __RELEASE_NOTES__: string[]

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string
  readonly VITE_SUPABASE_ANON_KEY: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
