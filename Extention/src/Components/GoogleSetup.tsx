import { useEffect, useState } from 'react'
import { Mail, ShieldCheck } from 'lucide-react'
import { create, enableRecovery, unlock, type Session } from '../Services/crypto'
import { forgetGmail, rememberGmail, redirectURL } from '../Services/google'
import {
  clearSetup,
  keyDigest,
  readSetup,
  setupKey,
  type GoogleSetupState,
  type SetupKind,
  type SetupRequest,
} from '../Services/setup'
import type { Data } from '../Services/model'
import { Notice, Secret, messageOf } from './Shared'

export function GoogleSetup({
  kind,
  session,
  onBusy,
  finish,
}: {
  kind: SetupKind
  session: Session
  onBusy: (value: boolean) => void
  finish: (s: Session | Data, msg: string) => Promise<void>
}) {
  const { data, envelope } = session
  const account = envelope.salt
  const mail = kind === 'mail'
  const [state, setState] = useState<GoogleSetupState | null>(null)
  const [ready, loaded] = useState(false)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [removing, remove] = useState(false)
  const [password, change] = useState('')
  const [code, enter] = useState('')
  const current = state?.kind === kind ? state : null
  const waiting = current?.stage === 'waiting'
  const connected = current?.stage === 'connected'
  const sent = current?.stage === 'sent'
  const failed = current?.stage === 'failed'
  const canRemove = mail ? data.gmail : data.recoveryEmail
  useEffect(() => {
    let alive = true
    let sequence = 0
    async function refresh() {
      const version = ++sequence
      try {
        const pending = await readSetup(account)
        if (alive && version === sequence) setState(pending)
      } catch {
        if (alive) fail('Cannot read Google setup. Try again.')
      } finally {
        if (alive) loaded(true)
      }
    }
    function changed(changes: Record<string, chrome.storage.StorageChange>, area: string) {
      if (area === 'session' && changes[setupKey(account)]) void refresh()
    }
    chrome.storage.onChanged.addListener(changed)
    void refresh()
    return () => {
      alive = false
      chrome.storage.onChanged.removeListener(changed)
    }
  }, [account])
  useEffect(() => {
    if (!state) return
    const timer = setTimeout(
      () => {
        void clearSetup(account, state.id).catch(() => {})
        setState(null)
        enter('')
        change('')
        fail('Google setup expired. Please start again.')
      },
      Math.max(0, state.expires - Date.now()),
    )
    return () => clearTimeout(timer)
  }, [state, account])
  async function submit() {
    if (busy || !ready || waiting) return
    fail('')
    wait(true)
    onBusy(true)
    try {
      if (state && !current && state.stage !== 'failed')
        throw new Error('Finish or cancel the other Google setup first.')
      if (removing) {
        await unlock(password, envelope)
        if (current) await clearSetup(account, current.id)
        if (mail) {
          await finish({ ...data, gmail: null }, 'Gmail disconnected')
          await forgetGmail(account)
        } else await finish(await create(password, data), 'Recovery key removed')
        return
      }
      if (connected || sent) {
        const active = await readSetup(account)
        if (active?.id !== current.id || active.stage !== current.stage)
          throw new Error('Setup expired. Please start again.')
        if (connected) {
          await rememberGmail(account, current.grant)
          await finish({ ...data, gmail: current.grant.email }, 'Gmail connected')
        } else {
          if ((await keyDigest(code)) !== current.digest)
            throw new Error('Use the newest recovery key sent to this address.')
          const enabled = await enableRecovery(session, password, code.trim(), current.email)
          await finish(enabled, 'Recovery key verified and enabled')
        }
        await clearSetup(account, current.id)
        return
      }
      await unlock(password, envelope)
      change('')
      const request: SetupRequest = { action: 'vaultx.authorize', kind, account }
      const result = await chrome.runtime.sendMessage(request)
      if (!result?.ok)
        throw new Error('Google sign-in could not start. Close any existing Google prompt and retry.')
    } catch (e) {
      fail(messageOf(e))
    } finally {
      wait(false)
      onBusy(false)
    }
  }
  async function discard() {
    if (!current) return
    try {
      await clearSetup(account, current.id)
      change('')
      enter('')
      fail('')
    } catch (e) {
      fail(messageOf(e))
    }
  }
  return (
    <form
      className="stack"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {removing ? (
        <p>
          {mail
            ? 'Disconnect this inbox and remove the cached sign-in from this profile.'
            : 'Remove email recovery for this vault? Older backups are unaffected.'}
        </p>
      ) : waiting ? (
        <p role="status">
          Finish sign-in in Google’s permission window. If Chrome closes this popup, reopen VaultX and
          log in to continue.
        </p>
      ) : connected ? (
        <>
          <div className="successNote">
            <ShieldCheck />
            Google account selected
          </div>
          <p>
            Connect <strong>{current.grant.email}</strong> to check recent codes when your vault is open?
          </p>
        </>
      ) : sent ? (
        <>
          <div className="successNote">
            <Mail />
            Recovery email sent
          </div>
          <p>
            Check <strong>{current.email}</strong> for “VaultX - Private recovery key”. Return to this
            popup with the key within 15 minutes.
          </p>
          <Secret
            label="Recovery key"
            value={code}
            onChange={enter}
            placeholder="Paste the key from Gmail"
          />
        </>
      ) : (
        !failed && (
          <>
            <p>
              {mail
                ? 'Choose the Google account where you receive codes. VaultX checks for recent codes while your vault is open.'
                : 'Allow Gmail to send a private reset key to your own verified email. Keep it private. Anyone with this key and the vault file can decrypt that copy.'}
            </p>
            <p>
              Google shows its own permission window. If this popup closes, reopen VaultX and log in to
              continue.
            </p>
          </>
        )
      )}
      {current?.stage === 'failed' && !removing && <Notice message={current.message} />}
      {!removing && !waiting && !sent && !connected && (
        <details className="googleHelp" open={failed}>
          <summary>Google access blocked? · 403</summary>
          <p>
            In Google Cloud, the project owner can open Google Auth Platform → Audience → Test users →
            Add users, add the exact Google email, then Save. Retry with that account.
          </p>
          <details>
            <summary>Redirect URI mismatch</summary>
            <code>{redirectURL()}</code>
          </details>
        </details>
      )}
      {!connected && !waiting && (
        <Secret label="Current VaultX password" value={password} onChange={change} />
      )}
      <Notice message={error} />
      {!waiting && (
        <button className={removing ? 'danger' : 'primary'} disabled={busy || !ready}>
          {busy
            ? 'Working…'
            : removing
              ? 'Confirm removal'
              : connected
                ? 'Finish connection'
                : sent
                  ? 'Verify recovery key'
                  : mail
                    ? 'Connect Google account'
                    : 'Email my recovery key'}
        </button>
      )}
      {current && !removing && (
        <button type="button" className="textButton" disabled={busy} onClick={() => void discard()}>
          {failed ? 'Dismiss error' : 'Cancel setup'}
        </button>
      )}
      {canRemove && !sent && !connected && !waiting && (
        <button
          type="button"
          className="textButton"
          disabled={busy}
          onClick={() => {
            remove(!removing)
            change('')
            fail('')
          }}
        >
          {removing ? 'Go back' : mail ? 'Disconnect Gmail' : 'Turn off email recovery'}
        </button>
      )}
    </form>
  )
}
