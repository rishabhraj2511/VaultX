// RFC 6238. Six digits, SHA-1, 30-second steps for common authenticator apps.
const base32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function newSeed() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => base32[b & 31]).join('')
}
export function otpUri(seed: string) {
  return (
    'otpauth://totp/VaultX:Local%20vault?issuer=VaultX&secret=' +
    seed +
    '&algorithm=SHA1&digits=6&period=30'
  )
}
export async function otp(seed: string, step: number) {
  if (!/^[A-Z2-7]{32}$/.test(seed)) throw new Error('Invalid authenticator configuration.')
  const bits = Array.from(seed, (c) => base32.indexOf(c).toString(2).padStart(5, '0')).join('')
  const raw = Uint8Array.from(bits.match(/.{8}/g)!, (n) => parseInt(n, 2))
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-1' }, false, ['sign'])
  raw.fill(0)
  const counter = new DataView(new ArrayBuffer(8))
  counter.setBigUint64(0, BigInt(step))
  const digest = new DataView(await crypto.subtle.sign('HMAC', key, counter))
  const offset = digest.getUint8(19) & 15
  return String((digest.getUint32(offset) & 0x7fffffff) % 1000000).padStart(6, '0')
}
export async function verifyCode(seed: string, code: string, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return false
  const step = Math.floor(now / 30000)
  const valid = await Promise.all([step - 1, step, step + 1].map((n) => otp(seed, n)))
  return valid.includes(code)
}
