// Deno entry point (send-push). The logic is in handler.ts (plain TypeScript, also run by local tests).
import { createClient } from 'npm:@supabase/supabase-js@2.119.2'
import { makeHandler } from './handler.ts'

Deno.serve(
  makeHandler({
    createClient,
    env: {
      SUPABASE_URL: Deno.env.get('SUPABASE_URL')!,
      SUPABASE_SERVICE_ROLE_KEY: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      VAPID_PUBLIC_KEY: Deno.env.get('VAPID_PUBLIC_KEY'),
      VAPID_PRIVATE_KEY: Deno.env.get('VAPID_PRIVATE_KEY'),
      VAPID_SUBJECT: Deno.env.get('VAPID_SUBJECT'),
    },
  }),
)
