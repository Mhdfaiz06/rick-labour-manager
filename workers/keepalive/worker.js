// rick-keepalive – Cloudflare Worker that pings the Supabase project once a day, so the free project
// is never paused for inactivity. It runs ONE thing: the keepalive_ping() database function (the only
// function the public key may run), which records the time; the developer Overview shows it.
//
// Settings (Cloudflare): SUPABASE_URL (var, in wrangler.toml) and SUPABASE_KEY (secret: the publishable key).
// Schedule: wrangler.toml [triggers] crons. Manual check: open the Worker's URL – it pings and shows the result.

export async function ping(env, fetchImpl = fetch) {
  const res = await fetchImpl(`${env.SUPABASE_URL}/rest/v1/rpc/keepalive_ping`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: '{}',
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`Keep-alive ping failed: HTTP ${res.status} ${text.slice(0, 200)}`)
  return JSON.parse(text) // the ping time
}

export default {
  // Daily, from the cron trigger. A thrown error shows as a failed run in Cloudflare's logs.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(ping(env).then((t) => console.log('keep-alive ok', t)))
  },
  // Manual check in a browser.
  async fetch(_req, env) {
    try {
      const t = await ping(env)
      return new Response(`Keep-alive OK – database pinged at ${t}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8' } })
    } catch (e) {
      return new Response(`${e.message}\n`, { status: 502, headers: { 'content-type': 'text/plain; charset=utf-8' } })
    }
  },
}
