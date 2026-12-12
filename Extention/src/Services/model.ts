export interface Login {
  id: string
  vaultId: string
  title: string
  username: string
  password: string
  website: string
  notes: string
  updated: number
  favorite: boolean
}
export interface Vault {
  id: string
  name: string
}
export function normalizeEmail(input: string) {
  const email = input.trim().toLowerCase()
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email) ||
    email.startsWith('.') ||
    email.includes('..') ||
    email.includes('.@') ||
    email.split('@')[0].length > 64
  )
    throw new Error('Enter a valid email address.')
  return email
}

export interface Data {
  // Absent only in vaults and encrypted backups made before local registration.
  loginEmail?: string
  vaults: Vault[]
  items: Login[]
  otpSeed: string | null
  gmail: string | null
  recoveryEmail: string | null
  minutes: number
  autofill: boolean
  pin: { salt: string; hash: string } | null
}

export function emptyData(autofill = true): Data {
  return {
    vaults: [{ id: crypto.randomUUID(), name: 'Personal' }],
    items: [],
    otpSeed: null,
    gmail: null,
    recoveryEmail: null,
    minutes: 5,
    autofill,
    pin: null,
  }
}

export function websiteURL(input: string) {
  const value = input.trim()
  if (!value || /[\s\\]/.test(value)) return null
  try {
    const url = new URL(value.includes('://') ? value : 'https://' + value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    return url
  } catch {
    return null
  }
}
export function matchesSite(item: Login, origin: string) {
  const url = websiteURL(item.website)
  return url?.protocol === 'https:' && url.origin === origin
}
function validText(value: unknown, limit: number, required = false): value is string {
  return typeof value === 'string' && value.length <= limit && (!required || !!value.trim())
}
function uniqueIDs(list: { id: string }[]) {
  return (
    list.every((x) => x && /^[a-zA-Z0-9-]{1,64}$/.test(x.id) && typeof x.id === 'string') &&
    new Set(list.map((x) => x.id)).size === list.length
  )
}

export function validateData(d: Data) {
  if (
    !d ||
    (d.loginEmail !== undefined &&
      (typeof d.loginEmail !== 'string' || normalizeEmail(d.loginEmail) !== d.loginEmail)) ||
    !Array.isArray(d.vaults) ||
    !d.vaults.length ||
    !Array.isArray(d.items) ||
    !uniqueIDs(d.vaults) ||
    !uniqueIDs(d.items) ||
    !d.vaults.every((v) => validText(v.name, 50, true)) ||
    new Set(d.vaults.map((v) => v.name.trim().toLowerCase())).size !== d.vaults.length ||
    (d.otpSeed !== null && (typeof d.otpSeed !== 'string' || !/^[A-Z2-7]{32}$/.test(d.otpSeed))) ||
    ![d.gmail, d.recoveryEmail].every(
      (x) => x === null || (validText(x, 320, true) && /^[^\s@]+@[^\s@]+$/.test(x)),
    ) ||
    typeof d.autofill !== 'boolean' ||
    ![1, 5, 15, 30].includes(d.minutes) ||
    (d.pin !== null &&
      (!d.pin ||
        !validText(d.pin.hash, 44, true) ||
        d.pin.hash.length !== 44 ||
        !validText(d.pin.salt, 24, true) ||
        d.pin.salt.length !== 24))
  )
    throw new Error('Invalid vault data. No changes were saved.')
  const ids = new Set(d.vaults.map((v) => v.id))
  for (const x of d.items) {
    if (
      !ids.has(x.vaultId) ||
      !validText(x.title, 150, true) ||
      !validText(x.username, 500) ||
      !validText(x.password, 4096) ||
      !x.password ||
      !validText(x.website, 2048) ||
      (x.website && !websiteURL(x.website)) ||
      !validText(x.notes, 20000) ||
      typeof x.favorite !== 'boolean' ||
      !Number.isSafeInteger(x.updated) ||
      x.updated < 0 ||
      x.updated > 8640000000000000
    )
      throw new Error('Invalid login in this vault. No changes were saved.')
  }
  return d
}

// Additive import. Preserve different passwords even when the account names match.
export function mergeBackup(current: Data, incoming: Data): Data {
  validateData(current)
  validateData(incoming)
  const vaults = [...current.vaults]
  const items = [...current.items]
  const names = new Map(vaults.map((v) => [v.name.toLowerCase(), v.id]))
  const remap = new Map<string, string>()
  for (const vault of incoming.vaults) {
    const name = vault.name.toLowerCase()
    if (!names.has(name)) {
      const id = crypto.randomUUID()
      vaults.push({ id, name: vault.name })
      names.set(name, id)
    }
    remap.set(vault.id, names.get(name)!)
  }
  const signature = (x: Login) =>
    JSON.stringify([x.vaultId, x.title, x.username, x.website, x.password, x.notes])
  const seen = new Set(items.map(signature))
  for (const item of incoming.items) {
    const next = { ...item, id: crypto.randomUUID(), vaultId: remap.get(item.vaultId)! }
    const fingerprint = signature(next)
    if (!seen.has(fingerprint)) {
      items.push(next)
      seen.add(fingerprint)
    }
  }
  return validateData({ ...current, vaults, items })
}

export const alphabets = {
  Uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  Lowercase: 'abcdefghijklmnopqrstuvwxyz',
  Numbers: '0123456789',
  Symbols: '!@#$%^&*()-_=+[]{}:,.?/~',
}
export type Choices = Record<keyof typeof alphabets, boolean>
export const defaults: Choices = { Uppercase: true, Lowercase: true, Numbers: true, Symbols: true }
function randomIndex(max: number) {
  const cutoff = 256 - (256 % max)
  const byte = new Uint8Array(1)
  do {
    crypto.getRandomValues(byte)
  } while (byte[0] >= cutoff)
  return byte[0] % max
}
export function generate(length = 20, options = defaults) {
  const sets = (Object.keys(alphabets) as (keyof Choices)[])
    .filter((k) => options[k])
    .map((k) => alphabets[k])
  if (!sets.length || !Number.isInteger(length) || length < 12 || length > 64)
    throw new Error('Invalid generator settings.')
  const pick = (s: string) => s[randomIndex(s.length)]
  const result = sets.map(pick)
  const pool = sets.join('')
  while (result.length < length) result.push(pick(pool))
  for (let i = length - 1; i > 0; i--) {
    const j = randomIndex(i + 1)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result.join('')
}
export function strength(password: string) {
  const groups = [/[A-Z]/, /[a-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length
  if (
    password.length < 12 ||
    new Set(password).size < 6 ||
    /^(password|letmein|qwerty|welcome|admin|123456|abcdefgh|iloveyou)/i.test(password) ||
    /^(.{1,12})\1+$/u.test(password)
  )
    return 'Weak'
  return (password.length >= 16 && groups >= 3) || (password.length >= 22 && groups >= 2)
    ? 'Strong'
    : 'Fair'
}
export function health(items: Login[]) {
  const counts = new Map<string, number>()
  for (const x of items) counts.set(x.password, (counts.get(x.password) ?? 0) + 1)
  const weak = items.filter((x) => strength(x.password) === 'Weak')
  const reused = items.filter((x) => counts.get(x.password)! > 1)
  const flagged = new Set([...weak, ...reused].map((x) => x.id))
  const percent = items.length ? Math.round((100 * (items.length - flagged.size)) / items.length) : null
  return { weak, reused, flagged, percent }
}
