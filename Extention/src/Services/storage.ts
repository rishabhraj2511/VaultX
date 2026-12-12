import { checkEnvelope, type Envelope } from './crypto.ts'

export const storageKey = 'vaultx.v2'
export async function initialize() {
  const local = chrome.storage.local
  await local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' })
  // Remove obsolete v1 authentication material only, never reset the storage area.
  await local.remove(['token', 'refresh_token'])
  await chrome.storage.session.remove(['googleOAuthState', 'googleCodeVerifier'])
  return read()
}

export async function read(): Promise<Envelope | null> {
  const values = await chrome.storage.local.get(storageKey)
  return Object.hasOwn(values, storageKey) ? checkEnvelope(values[storageKey]) : null
}
export const changedMessage = 'Vault changed in another window. Unlock again to view the latest version.'
export async function commit(previous: Envelope | null, next: Envelope) {
  // Serialize across the popup and full tab. A stale editor must never win.
  await navigator.locks.request(storageKey, async () => {
    const current = await read()
    if (JSON.stringify(current) !== JSON.stringify(previous ? checkEnvelope(previous) : null))
      throw new Error(changedMessage)
    try {
      await chrome.storage.local.set({ [storageKey]: checkEnvelope(next) })
    } catch {
      throw new Error('Chrome could not save the vault. Check free space and try again.')
    }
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
