import type { Grant } from './google.ts'

export type SetupKind = 'mail' | 'recovery'
export type SetupRequest = { action: 'vaultx.authorize'; account: string; kind: SetupKind }
export type GoogleSetupState = { id: string; expires: number; kind: SetupKind } & (
  | { stage: 'waiting' }
  | { stage: 'failed'; message: string }
  | { stage: 'connected'; kind: 'mail'; grant: Grant }
  | { stage: 'sent'; kind: 'recovery'; email: string; digest: string }
)

export const setupKey = (account: string) => 'vaultx.setup.' + account
export const duration = 15 * 60_000

export async function readSetup(account: string): Promise<GoogleSetupState | null> {
  const key = setupKey(account)
  const value = (await chrome.storage.session.get(key))[key] as GoogleSetupState | undefined
  return value && value.expires > Date.now() ? value : null
}

export async function clearSetup(account: string, id: string) {
  const key = setupKey(account)
  await navigator.locks.request(key, async () => {
    if (((await chrome.storage.session.get(key))[key] as GoogleSetupState | undefined)?.id === id)
      await chrome.storage.session.remove(key)
  })
}

export async function keyDigest(key: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key.trim()))
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
}
