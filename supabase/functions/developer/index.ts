// Deno entry point (developer). The logic is in handler.ts (plain TypeScript, also run by local tests).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import { makeHandler } from './handler.ts'

Deno.serve(
  makeHandler({
    createClient,
    env: {
      SUPABASE_URL: Deno.env.get('SUPABASE_URL')!,
      SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      SUPABASE_ANON_KEY: Deno.env.get('SUPABASE_ANON_KEY'),
      ALLOWED_ORIGINS: Deno.env.get('ALLOWED_ORIGINS'),
    },
  }),
)
