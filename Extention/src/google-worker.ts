// Only interactive Google consent runs here. No vault password, decrypted
// login data, or vault key is passed to this worker.
import { connectGmail, sendRecovery } from './Services/google.ts'
import { recoveryCode } from './Services/crypto.ts'
import {
  duration,
  keyDigest,
  readSetup,
  setupKey,
  type GoogleSetupState,
  type SetupRequest,
} from './Services/setup.ts'

export function validRequest(
  input: unknown,
  sender: chrome.runtime.MessageSender,
): input is SetupRequest {
  const request = input as SetupRequest | null
  return (
    sender.id === chrome.runtime.id &&
    sender.url === chrome.runtime.getURL('index.html') &&
    request?.action === 'vaultx.authorize' &&
    (request.kind === 'recovery' || request.kind === 'mail') &&
    typeof request.account === 'string' &&
    /^[a-zA-Z0-9+/]{22}==$/.test(request.account)
  )
}

export async function runSetup({ account, kind }: SetupRequest) {
  const key = setupKey(account)
  const id = crypto.randomUUID()
  const expires = Date.now() + duration
  await navigator.locks.request(key, async () => {
    if ((await readSetup(account))?.stage === 'waiting')
      throw new Error('Google sign-in is already in progress.')
    await chrome.storage.session.set({ [key]: { id, kind, expires, stage: 'waiting' } })
  })
  let state: GoogleSetupState
  try {
    if (kind === 'mail') {
      const grant = await connectGmail()
      state = { kind, id, stage: 'connected', grant, expires: Math.min(expires, grant.expires) }
    } else {
      const keyToSend = recoveryCode()
      const email = await sendRecovery(keyToSend, async () => (await readSetup(account))?.id === id)
      state = { kind, id, stage: 'sent', email, digest: await keyDigest(keyToSend), expires }
    }
  } catch (e) {
    state = {
      kind,
      id,
      expires,
      stage: 'failed',
      message: e instanceof Error ? e.message : 'Could not connect Google.',
    }
  }
  // A user may discard a pending setup before the Google window closes.
  const saved = await navigator.locks.request(key, async () => {
    if ((await readSetup(account))?.id !== id) return false
    await chrome.storage.session.set({ [key]: state })
    return true
  })
  if (saved && chrome.action?.openPopup) {
    try {
      await chrome.action.openPopup()
    } catch {
      /* Reopen from the toolbar if Chrome declines. */
    }
  }
}

chrome.runtime.onMessage.addListener((request: unknown, sender, respond) => {
  if (!validRequest(request, sender)) return false
  void runSetup(request).then(
    () => respond({ ok: true }),
    () => respond({ ok: false }),
  )
  return true
})
