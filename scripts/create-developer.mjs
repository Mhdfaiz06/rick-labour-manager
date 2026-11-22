// Creates the developer (system) account, or resets its PIN.
//
// The service-role key is read from the environment ONLY — never put it in a file.
//   PowerShell:  $env:SUPABASE_URL="https://<ref>.supabase.co"; $env:SUPABASE_SERVICE_ROLE_KEY="<key>"
//   Then:        node scripts/create-developer.mjs
// Close the terminal afterwards so the key isn't left in the session.
//
// Mobile number is fixed: 0000009895. The PIN you type is hidden, is only ever
// stored as a salted hash, and is never printed. The account's Supabase password
// is a random value nobody knows, so the PIN only works through the app's
// developer sign-in (which locks after 5 wrong PINs for 15 minutes).
// Needs Node 22.18+ (imports the shared TypeScript helpers directly).

import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { createClient } from '@supabase/supabase-js'
import {
  DEVELOPER_PHONE,
  formatPhone,
  isValidPin,
  phoneToEmail,
} from '../supabase/functions/_shared/phone.ts'
import { hashPin, randomPassword } from '../supabase/functions/_shared/pin_hash.ts'

/** A message for the person running the script; ends the script with "nothing was changed" style text. */
class Stop extends Error {}

// When input is piped (not typed), one reader must serve every question.
let pipedLines = null

/** Ask a normal (visible) question. */
async function ask(prompt) {
  if (stdin.isTTY) {
    const rl = createInterface({ input: stdin, output: stdout })
    const answer = await rl.question(prompt)
    rl.close()
    return answer
  }
  stdout.write(prompt)
  pipedLines ??= createInterface({ input: stdin, terminal: false })[Symbol.asyncIterator]()
  const { value } = await pipedLines.next()
  stdout.write('\n')
  return value ?? ''
}

/** Read a 6-digit PIN without showing it (stars instead). */
async function askPin(prompt) {
  // Not an interactive terminal: input can't be hidden, but it is still never printed back.
  if (!stdin.isTTY) return (await ask(prompt)).trim()
  return new Promise((resolve) => {
    let pin = ''
    stdout.write(prompt)
    stdin.setRawMode(true)
    stdin.resume()
    stdin.setEncoding('utf8')
    const onData = (chunk) => {
      for (const c of chunk) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false)
          stdin.pause()
          stdin.removeListener('data', onData)
          stdout.write('\n')
          resolve(pin)
          return
        }
        if (c === '\u0003') {
          // Ctrl+C
          stdin.setRawMode(false)
          stdout.write('\nCancelled. Nothing was changed.\n')
          process.exit(130)
        }
        if (c === '\u007f' || c === '\b') {
          if (pin) {
            pin = pin.slice(0, -1)
            stdout.write('\b \b')
          }
        } else if (/^\d$/.test(c) && pin.length < 6) {
          pin += c
          stdout.write('*')
        }
      }
    }
    stdin.on('data', onData)
  })
}

async function askNewPin() {
  const first = await askPin('New 6-digit PIN: ')
  if (!/^\d{6}$/.test(first)) throw new Stop('The PIN must be exactly 6 digits. Nothing was changed.')
  if (!isValidPin(first)) {
    throw new Stop(
      'Please choose a harder PIN (not all the same digit, not 123456 or 654321). Nothing was changed.',
    )
  }
  const second = await askPin('Type the PIN again: ')
  if (first !== second) throw new Stop("The two PINs don't match. Nothing was changed.")
  return first
}

async function resetPin(db, existing) {
  const answer = (
    await ask(`A developer account already exists (${existing.full_name}). Reset its PIN? (y/N): `)
  )
    .trim()
    .toLowerCase()
  if (answer !== 'y' && answer !== 'yes') {
    console.log('Nothing was changed.')
    return
  }
  const pin = await askNewPin()
  const { error } = await db.rpc('dev_set_pin_hash', {
    p_hash: await hashPin(pin),
    p_via: 'create-developer script',
  })
  if (error) throw new Stop(`Could not reset the PIN: ${error.message}`)
  console.log('')
  console.log('Developer PIN reset. Any lock from wrong PINs has been cleared.')
}

async function create(db) {
  const email = phoneToEmail(DEVELOPER_PHONE)
  const fullName = (await ask('Developer full name: ')).trim().replace(/\s+/g, ' ')
  if (fullName.length < 2 || fullName.length > 80)
    throw new Stop('Name must be 2 to 80 characters. Nothing was changed.')
  const pin = await askNewPin()

  let userId
  const { data: created, error: cErr } = await db.auth.admin.createUser({
    email,
    password: randomPassword(), // never used, never stored
    email_confirm: true,
    user_metadata: { full_name: fullName, phone: DEVELOPER_PHONE },
  })
  if (created?.user) {
    userId = created.user.id
  } else if (cErr && /already/i.test(cErr.message)) {
    // A login was left behind by an earlier, interrupted run: reuse it.
    for (let page = 1; page < 20 && !userId; page++) {
      const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 })
      if (error) throw new Stop(`Could not look up the existing login: ${error.message}`)
      userId = data.users.find((u) => u.email === email)?.id
      if (data.users.length < 200) break
    }
    if (!userId) throw new Stop('A login for this number exists but could not be found. Nothing was changed.')
    await db.auth.admin.updateUserById(userId, { password: randomPassword(), ban_duration: 'none' })
  } else {
    throw new Stop(`Could not create the login: ${cErr?.message}`)
  }

  const { error: pErr } = await db.rpc('dev_create_developer', { p_id: userId, p_full_name: fullName })
  if (pErr) {
    if (created?.user) await db.auth.admin.deleteUser(userId)
    throw new Stop(`Could not create the developer profile: ${pErr.message}`)
  }
  const { error: hErr } = await db.rpc('dev_set_pin_hash', {
    p_hash: await hashPin(pin),
    p_via: 'create-developer script',
  })
  if (hErr) {
    throw new Stop(
      `The account was created but the PIN could not be saved: ${hErr.message}\nRun this script again and answer "y" to set the PIN.`,
    )
  }

  console.log('')
  console.log('Developer account created.')
  console.log(`  Name:   ${fullName}`)
  console.log(`  Mobile: ${formatPhone(DEVELOPER_PHONE)}  (type 0000009895 on the sign-in screen)`)
  console.log('Sign in with the PIN you just chose.')
}

async function main() {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Stop(
      'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in this terminal first (see the top of this file).',
    )
  }
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: existing, error } = await db
    .from('profiles')
    .select('id, full_name')
    .eq('role', 'developer')
    .maybeSingle()
  if (error) {
    throw new Stop(
      `Could not reach the database: ${error.message}\nCheck SUPABASE_URL, the key, and that the migrations have been pushed.`,
    )
  }
  if (existing) await resetPin(db, existing)
  else await create(db)
}

try {
  await main()
} catch (e) {
  console.error(e instanceof Stop ? e.message : `Something went wrong: ${e?.message ?? e}`)
  process.exitCode = 1
} finally {
  // Let Node finish on its own (a hard exit can trip a Windows networking assertion).
  pipedLines?.return?.()
  stdin.pause()
}
