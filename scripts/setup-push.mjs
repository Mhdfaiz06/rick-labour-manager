// One-time setup of phone notifications (Web Push).
//
//   node scripts/setup-push.mjs
//
// 1. Makes a new VAPID key pair on this computer.
// 2. Stores it as Supabase Edge Function secrets (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT)
//    with `npx supabase secrets set` – the private key is passed straight to the CLI and never shown.
// 3. Writes the PUBLIC key into .env.production and .env.development.local (VITE_VAPID_PUBLIC_KEY);
//    the app needs it to subscribe phones. Both files are git-ignored.
// Running it again makes NEW keys: phones then have to switch notifications on again.
// Needs: Node 22+, and the Supabase CLI logged in (`npx supabase login`).
import { webcrypto } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'

const PROJECT_REF = process.argv[2] ?? 'evayanxepugzleatrqqf'
const SUBJECT = 'https://rick-labour.pages.dev'
const ENV_FILES = ['.env.production', '.env.development.local']
const b64u = (buf) => Buffer.from(buf).toString('base64url')

function readEnvKey(file) {
  if (!existsSync(file)) return null
  return /^VITE_VAPID_PUBLIC_KEY=(.+)$/m.exec(readFileSync(file, 'utf8'))?.[1] ?? null
}

async function main() {
  if (ENV_FILES.some(readEnvKey)) {
    const rl = createInterface({ input: process.stdin, output: process.stdout })
    const a = (await rl.question('Push keys already exist. Make NEW ones? Phones will need to switch notifications on again. (y/N): ')).trim().toLowerCase()
    rl.close()
    if (a !== 'y' && a !== 'yes') {
      console.log('Nothing was changed.')
      return
    }
  }

  const pair = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const publicKey = b64u(await webcrypto.subtle.exportKey('raw', pair.publicKey))
  const privateKey = (await webcrypto.subtle.exportKey('jwk', pair.privateKey)).d

  console.log('Storing the keys as Supabase secrets (the private key is not shown)…')
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx'
  const r = spawnSync(
    npx,
    ['supabase', 'secrets', 'set', `VAPID_PUBLIC_KEY=${publicKey}`, `VAPID_PRIVATE_KEY=${privateKey}`,
      `VAPID_SUBJECT=${SUBJECT}`, '--project-ref', PROJECT_REF],
    { stdio: ['inherit', 'pipe', 'pipe'], encoding: 'utf8', shell: process.platform === 'win32' },
  )
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`.replaceAll(privateKey, '***')
  if (r.status !== 0) {
    console.error(out.trim())
    console.error('Could not store the secrets. Is the Supabase CLI logged in? (npx supabase login). Nothing else was changed.')
    process.exitCode = 1
    return
  }
  console.log(out.trim() || 'Finished supabase secrets set.')

  for (const f of ENV_FILES) {
    const text = existsSync(f) ? readFileSync(f, 'utf8') : ''
    const line = `VITE_VAPID_PUBLIC_KEY=${publicKey}`
    const next = /^VITE_VAPID_PUBLIC_KEY=.*$/m.test(text)
      ? text.replace(/^VITE_VAPID_PUBLIC_KEY=.*$/m, line)
      : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`
    writeFileSync(f, next)
  }
  console.log('')
  console.log('Push notifications are set up.')
  console.log(`  Public key saved in ${ENV_FILES.join(' and ')} (not secret).`)
  console.log('  Private key stored only in Supabase secrets.')
}

await main()
