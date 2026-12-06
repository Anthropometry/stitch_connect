// Creates the push keys (VAPID, M3b, SETUP.md §7). Run it piped into wrangler so the private key
// goes straight to Cloudflare and is never shown or saved:
//   node scripts/vapid-keys.mjs | npx.cmd wrangler secret put VAPID_PRIVATE_KEY
// The public key is printed on the screen (it is public by design) for app/wrangler.jsonc.
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const b64url = (b) => Buffer.from(b).toString('base64url')
const publicKey = b64url(await crypto.subtle.exportKey('raw', pair.publicKey))
const { d } = await crypto.subtle.exportKey('jwk', pair.privateKey)
console.error(`\nPublic push key (safe to share, paste it to Claude):\n${publicKey}\n`)
process.stdout.write(d)
