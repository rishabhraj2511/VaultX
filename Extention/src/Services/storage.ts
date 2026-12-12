import { normalizeEmail } from './model.ts'
import { checkEnvelope, type Envelope } from './crypto.ts'

export const storageKey = 'vaultx.v2'
export async function initialize() {
  const local = chrome.storage.local
  await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  // Remove obsolete v1 authentication material only, never reset the storage area.
  await local.remove(['token', 'refresh_token'])
  await chrome.storage.session.remove(['googleOAuthState', 'googleCodeVerifier', 'vaultx.gmail'])
  return read()
}

export interface Accounts {
  format: 'VaultX-accounts'
  version: 1
  salt: string
  profiles: Record<string, Envelope>
}

export type Stored = Accounts | Envelope | null
export const changedMessage = 'Vault changed in another window. Log in again to see the latest version.'
export const duplicateMessage =
  'This email is already registered in this Chrome profile. Log in instead.'

export function parseStored(input: unknown): Exclude<Stored, null> {
  const value = input as Accounts
  if (value?.format !== 'VaultX-accounts') return checkEnvelope(input)
  const invalid = new Error('The local account list is damaged. Existing data has not been changed.')
  if (
    value.version !== 1 ||
    typeof value.salt !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(value.salt) ||
    !value.profiles ||
    typeof value.profiles !== 'object' ||
    Array.isArray(value.profiles)
  )
    throw invalid
  const profiles: Record<string, Envelope> = {}
  for (const [id, envelope] of Object.entries(value.profiles)) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw invalid
    profiles[id] = checkEnvelope(envelope)
  }
  if (!Object.keys(profiles).length) throw invalid
  return { format: 'VaultX-accounts', version: 1, salt: value.salt, profiles }
}

export async function read(): Promise<Stored> {
  const values = await chrome.storage.local.get(storageKey)
  return Object.hasOwn(values, storageKey) ? parseStored(values[storageKey]) : null
}

// This index locates a vault, it never authenticates the user. The email is
// also checked inside the authenticated encrypted payload before login.
async function profileId(salt: string, email: string) {
  const input = new TextEncoder().encode('VaultX/profile/1/' + salt + '/' + normalizeEmail(email))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input))
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function lookup(store: Stored, email: string): Promise<Envelope | null> {
  if (!store || store.format !== 'VaultX-accounts') return null
  return store.profiles[await profileId(store.salt, email)] ?? null
}

export function contains(store: Stored, iv: string) {
  return store?.format === 'VaultX-accounts'
    ? Object.values(store.profiles).some((v) => v.iv === iv)
    : store?.iv === iv
}

// Each operation rewrites the directory once under a Web Lock. A legacy v2.0
// envelope is only replaced after the owner opens it and confirms their email.
export async function commit(
  email: string,
  previous: Envelope | null,
  next: Envelope,
): Promise<Accounts> {
  return navigator.locks.request(storageKey, async () => {
    const stored = await read()
    const directory: Accounts =
      stored?.format === 'VaultX-accounts'
        ? stored
        : { format: 'VaultX-accounts', version: 1, salt: crypto.randomUUID(), profiles: {} }
    const id = await profileId(directory.salt, email)
    const current = stored?.format === 'VaultX' ? stored : (directory.profiles[id] ?? null)
    if (!previous && directory.profiles[id]) throw new Error(duplicateMessage)
    if (JSON.stringify(current) !== JSON.stringify(previous ? checkEnvelope(previous) : null))
      throw new Error(changedMessage)
    directory.profiles[id] = checkEnvelope(next)
    try {
      await chrome.storage.local.set({ [storageKey]: directory })
    } catch {
      throw new Error('Chrome could not save the vault. Check free space and try again.')
    }
    return directory
  })
}

export function download(envelope: Envelope) {
  const blob = new Blob([JSON.stringify(checkEnvelope(envelope))], { type: 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'VaultX-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}
