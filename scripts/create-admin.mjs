// One-time bootstrap: creates the first admin (DGM) and prints a temporary PIN.
//
// The service-role key is read from the environment ONLY — never put it in a file.
//   PowerShell:  $env:SUPABASE_URL="https://<ref>.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="<key>"
//   Then:        node scripts/create-admin.mjs
// Close the terminal afterwards so the key isn't left in the session.
// Needs Node 22.18+ (imports the shared TypeScript phone helpers directly).

import { createInterface } from 'node:readline/promises'
import { stdin as input, stdout as output } from 'node:process'
import { createClient } from '@supabase/supabase-js'
import { formatPhone, generateTempPin, normalisePhone, phoneToEmail } from '../supabase/functions/_shared/phone.ts'

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in this terminal first (see the top of this file).')
  process.exit(1)
}

const rl = createInterface({ input, output })
const fullName = (await rl.question('DGM full name: ')).trim().replace(/\s+/g, ' ')
const phone = normalisePhone(await rl.question('DGM mobile number: '))
rl.close()

if (fullName.length < 2 || fullName.length > 80) {
  console.error('Name must be 2 to 80 characters.')
  process.exit(1)
}
if (!phone) {
  console.error('That is not a valid Indian mobile number.')
  process.exit(1)
}

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const { data: existing, error: exErr } = await db.from('profiles').select('id, role').eq('phone', phone).maybeSingle()
if (exErr) {
  console.error('Could not reach the database:', exErr.message)
  console.error('Check SUPABASE_URL and that the migrations have been pushed (npx supabase db push).')
  process.exit(1)
}
if (existing) {
  console.error(`${formatPhone(phone)} is already registered. Ask an admin to reset the PIN in the app.`)
  process.exit(1)
}

const tempPin = generateTempPin()
const { data: created, error } = await db.auth.admin.createUser({
  email: phoneToEmail(phone),
  password: tempPin,
  email_confirm: true,
  user_metadata: { full_name: fullName, phone },
})
if (error || !created.user) {
  console.error('Could not create the login:', error?.message)
  process.exit(1)
}

const { error: pErr } = await db.from('profiles').insert({
  id: created.user.id,
  full_name: fullName,
  phone,
  role: 'admin',
  road_access: 'ALL',
  must_change_pin: true,
})
if (pErr) {
  await db.auth.admin.deleteUser(created.user.id)
  console.error('Could not create the profile:', pErr.message)
  process.exit(1)
}

await db.from('audit_log').insert({
  action: 'user.created',
  entity: 'user',
  entity_id: created.user.id,
  details: { full_name: fullName, phone, role: 'admin', road_access: 'ALL', via: 'create-admin script' },
})

console.log('')
console.log('Admin created.')
console.log(`  Name:          ${fullName}`)
console.log(`  Mobile:        ${formatPhone(phone)}`)
console.log(`  Temporary PIN: ${tempPin}`)
console.log('')
console.log('Sign in with this PIN; the app will ask you to set your own.')
