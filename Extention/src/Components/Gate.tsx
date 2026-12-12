import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, FileUp, LockKeyhole, Mail, ShieldCheck } from 'lucide-react'
import { create, openBackup, unlock, type Envelope, type Session } from '../Services/crypto'
import { verifyCode } from '../Services/authenticator'
import { emptyData, strength } from '../Services/model'
import { Code, Header, LocalNote, Notice, Safe, Secret, messageOf } from './Shared'

export function checkNewSecret(value: string, confirm: string) {
  if (value !== confirm) throw new Error('The passwords do not match.')
  if (value.trim().length < 12 || strength(value) === 'Weak')
    throw new Error('Try a longer password with less predictable words.')
}

type Mode = 'new' | 'open' | 'restore' | 'reset'
const titles = {
  new: 'Create your vault',
  open: 'Welcome back',
  restore: 'Restore a backup',
  reset: 'Reset your password',
}
const subtitles = {
  new: 'Choose a master password you can remember.',
  open: 'Enter your master password to unlock VaultX.',
  restore: 'Use the password that protected this backup.',
  reset: 'Find the private recovery key sent to Gmail during setup.',
}

export function Gate({
  stored,
  enter,
  reason,
}: {
  stored: Envelope | null
  enter: (s: Session, write: boolean) => Promise<void>
  reason: string
}) {
  const home = stored ? 'open' : 'new'
  const [mode, change] = useState<Mode>(home)
  const [pass, setPass] = useState('')
  const [second, setSecond] = useState('')
  const [recovery, key] = useState('')
  const [file, pick] = useState<File | null>(null)
  const [code, otp] = useState('')
  const [error, fail] = useState('')
  const [needsOtp, ask] = useState(false)
  const [useKey, toggle] = useState(false)
  const [attempts, count] = useState(0)
  const resetting = mode === 'reset' || (mode === 'restore' && useKey)
  const [busy, wait] = useState(false)
  function switchTo(next: Mode) {
    change(next)
    toggle(false)
    count(0)
    fail('')
    otp('')
    ask(false)
    key('')
    setPass('')
    setSecond('')
    pick(null)
  }
  useEffect(() => {
    if (!needsOtp) return
    const timeout = setTimeout(() => {
      switchTo(stored ? 'open' : 'new')
      fail('Verification expired. Please start again.')
    }, 120000)
    return () => clearTimeout(timeout)
  }, [needsOtp, stored])
  async function submit() {
    if (busy) return
    wait(true)
    fail('')
    try {
      if (mode === 'new' || resetting) checkNewSecret(pass, second)
      if (mode === 'restore' && !file) throw new Error('Choose an encrypted VaultX backup.')
      let session =
        mode === 'new'
          ? await create(
              pass,
              emptyData((await chrome.storage.local.get('autofillEnabled')).autofillEnabled !== false),
            )
          : mode === 'restore'
            ? await openBackup(file!, useKey ? recovery : pass, useKey)
            : await unlock(mode === 'reset' ? recovery : pass, stored, mode === 'reset')
      if (session.data.otpSeed) {
        if (!needsOtp) {
          ask(true)
          return
        }
        if (!(await verifyCode(session.data.otpSeed, code))) {
          if (attempts >= 2) {
            switchTo(home)
            throw new Error('Too many invalid codes. Enter your password again.')
          }
          count(attempts + 1)
          otp('')
          throw new Error('Invalid code. Check your authenticator and device clock.')
        }
      }
      if (resetting) session = await create(pass, { ...session.data, pin: null })
      await enter(session, mode !== 'open')
    } catch (e) {
      fail(messageOf(e))
    } finally {
      wait(false)
    }
  }
  return (
    <div className="gate">
      <Header />
      <div className="gateWrap">
        <div className={'gateArt ' + (resetting ? 'compact' : '')}>
          <Safe />
          <div className="desktopOnly">
            <h2>Private by design.</h2>
            <p>
              One password for your vault.
              <br />
              Your logins stay on this device.
            </p>
          </div>
        </div>
        <form
          className="gateForm stack"
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="intro">
            <h1>{needsOtp ? 'Two-step verification' : titles[mode]}</h1>
            <p>
              {needsOtp
                ? 'Enter the six-digit code from your authenticator app.'
                : resetting
                  ? 'Use the key from your VaultX recovery email. Set up a new PIN and recovery key after resetting.'
                  : subtitles[mode]}
            </p>
          </div>
          {needsOtp ? (
            <Code value={code} onChange={otp} />
          ) : (
            <>
              {mode === 'restore' && (
                <label>
                  Encrypted backup
                  <input
                    type="file"
                    accept=".json"
                    required
                    onChange={(e) => pick(e.target.files?.[0] || null)}
                  />
                </label>
              )}
              {mode === 'restore' && (
                <button
                  type="button"
                  className="textButton"
                  onClick={() => {
                    toggle(!useKey)
                    setPass('')
                    setSecond('')
                    key('')
                    fail('')
                  }}
                >
                  {useKey ? 'Use backup password' : 'Use emailed recovery key instead'}
                </button>
              )}
              {resetting && (
                <button
                  type="button"
                  className="textButton"
                  onClick={() =>
                    void chrome.tabs.create({
                      url:
                        'https://mail.google.com/mail/u/0/#search/' +
                        encodeURIComponent('from:me subject:"VaultX - Private recovery key"'),
                    })
                  }
                >
                  <Mail />
                  Find recovery email in Gmail
                </button>
              )}
              {resetting && (
                <Secret
                  label="Recovery key"
                  value={recovery}
                  onChange={key}
                  placeholder="Paste the key from Gmail"
                  autoFocus
                />
              )}
              <Secret
                label={resetting ? 'New master password' : 'Master password'}
                value={pass}
                onChange={setPass}
                autoFocus={!resetting}
                placeholder={
                  mode === 'new' || resetting ? 'At least 12 characters' : 'Enter master password'
                }
              />
              {(mode === 'new' || resetting) && (
                <Secret
                  label="Confirm password"
                  value={second}
                  onChange={setSecond}
                  placeholder="Repeat master password"
                />
              )}
            </>
          )}
          <Notice message={error || (mode === home ? reason : '')} />
          <button className="primary" disabled={busy}>
            {busy
              ? 'Working…'
              : needsOtp
                ? 'Verify and unlock'
                : mode === 'new'
                  ? 'Create vault'
                  : mode === 'open'
                    ? 'Unlock vault'
                    : resetting
                      ? 'Reset and unlock'
                      : 'Restore vault'}
            <ArrowRight />
          </button>
          {mode !== home || needsOtp ? (
            <button type="button" className="textButton" onClick={() => switchTo(home)} disabled={busy}>
              <ArrowLeft />
              Back
            </button>
          ) : mode === 'new' ? (
            <button
              type="button"
              className="textButton"
              onClick={() => switchTo('restore')}
              disabled={busy}
            >
              <FileUp />
              Restore encrypted backup
            </button>
          ) : stored?.recovery ? (
            <button
              type="button"
              className="textButton"
              disabled={busy}
              onClick={() => switchTo('reset')}
            >
              <Mail />
              Forgot master password?
            </button>
          ) : (
            <p className="hint">
              <LockKeyhole />
              Email recovery is off. Enable it in Settings after unlocking.
            </p>
          )}
          {mode === 'new' ? (
            <p className="hint">
              <ShieldCheck />
              Keep this password safe. Set up email recovery in Settings.
            </p>
          ) : (
            <LocalNote />
          )}
        </form>
      </div>
    </div>
  )
}
