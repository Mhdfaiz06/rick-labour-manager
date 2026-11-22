// admin-users – user management for the DGM (admin).
// The service-role key is provided by Supabase as an env var and never leaves the server.
//
// POST { action: 'create' | 'reset_pin' | 'set_active' | 'update' | 'list', ... }
// Errors return { error: "<plain English>" } with a 4xx/5xx status.
// The developer account is listed (marked protected) but can't be changed here.

import type { createClient as CreateClient } from 'npm:@supabase/supabase-js@2.119.2'
import { bearer, HttpError, readBody, serve, type Env } from '../_shared/http.ts'
import { caller, createUser, listUsers, resetPin, setActive, updateUser } from '../_shared/users.ts'

export function makeHandler(deps: { createClient: typeof CreateClient; env: Env }) {
  const { env } = deps
  return (req: Request) =>
    serve(env, req, async () => {
      const db = deps.createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false, autoRefreshToken: false },
      })
      const me = await caller(db, bearer(req), ['admin', 'developer'], 'Only the DGM can manage users.')
      const body = await readBody(req)
      switch (body.action) {
        case 'create':
          return createUser(db, me, body)
        case 'reset_pin':
          return resetPin(db, me, body)
        case 'set_active':
          return setActive(db, me, body)
        case 'update':
          return updateUser(db, me, body)
        case 'list':
          return listUsers(db)
        default:
          throw new HttpError(400, 'Unknown action.')
      }
    })
}
