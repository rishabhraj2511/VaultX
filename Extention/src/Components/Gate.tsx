import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, FileUp, Mail, ShieldCheck, CheckCircle2 } from 'lucide-react'
import { create, encrypt, openBackup, unlock, type Envelope, type Session } from '../Services/crypto'
import { verifyCode } from '../Services/authenticator'
import { emptyData, normalizeEmail, strength } from '../Services/model'
import { duplicateMessage, lookup, type Stored } from '../Services/storage'
import { Code, Header, Notice, Safe, Secret, messageOf } from './Shared'

export function checkNewSecret(value: string, confirm: string) {
  if (value !== confirm) throw new Error('The passwords do not match.')
  if (value.trim().length < 12 || strength(value) === 'Weak')
    throw new Error('Use at least 12 characters and avoid predictable patterns.')
}

type Mode = 'register' | 'login' | 'link' | 'restore' | 'reset'
const titles = {
  register: 'Register',
  login: 'Login',
  link: 'Add your login email',
  restore: 'Restore backup',
  reset: 'Reset password',
}
const descriptions = {
  register: 'Choose an email and a password for this device.',
  login: 'Enter your email and password to open your vault.',
  link: 'Your existing vault is here. Add an email using your current master password to keep your saved logins.',
  restore: 'Use the email and password for this backup. For a v2.0 backup, choose your login email.',
  reset:
    'Use the recovery key previously sent to your Gmail. Your PIN and email recovery will need to be set up again.',
}
const invalidLogin = 'Incorrect email or password. Check the account on this device.'

export function Gate({
  stored,
  enter,
  register,
  reason,
}: {
  stored: Stored
  enter: (session: Session) => Promise<void>
  register: (session: Session, previous: Envelope | null) => Promise<void>
  reason: string
}) {
  const legacy = stored?.format === 'VaultX' ? stored : null
  const home = legacy ? 'link' : stored ? 'login' : 'register'
  const [mode, setMode] = useState<Mode>(home)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [recovery, setRecovery] = useState('')
  const [file, pick] = useState<File | null>(null)
  const [code, setCode] = useState('')
  const [error, fail] = useState(reason)
  const [success, notify] = useState('')
  const [needsOtp, ask] = useState(false)
  const [useKey, toggle] = useState(false)
  const [attempts, count] = useState(0)
  const [busy, wait] = useState(false)
  const resetting = mode === 'reset' || (mode === 'restore' && useKey)
  const creating = mode === 'register' || resetting
  const canRecover =
    legacy?.recovery ||
    (stored?.format === 'VaultX-accounts' && Object.values(stored.profiles).some((x) => x.recovery))
  function switchTo(next: Mode) {
    setMode(next)
    toggle(false)
    count(0)
    fail('')
    notify('')
    setCode('')
    ask(false)
    setRecovery('')
    setPassword('')
    setConfirm('')
    pick(null)
  }
  useEffect(() => {
    if (!needsOtp) return
    const timeout = setTimeout(() => {
      switchTo(home)
      fail('Verification expired. Please start again.')
    }, 120000)
    return () => clearTimeout(timeout)
  }, [needsOtp, home])
  useEffect(() => {
    if (legacy === null && mode === 'link') switchTo('login')
    if (legacy !== null && mode !== 'link' && mode !== 'reset') switchTo('link')
  }, [legacy, mode])
  async function submit() {
    if (busy) return
    wait(true)
    fail('')
    notify('')
    try {
      const address = normalizeEmail(email)
      const existing = await lookup(stored, address)
      if (creating) checkNewSecret(password, confirm)
      if (mode === 'register' || mode === 'restore') {
        if (existing) throw new Error(duplicateMessage)
        if (legacy) throw new Error('Link your existing vault first.')
      }
      if (mode === 'register') {
        const preferences = await chrome.storage.local.get('autofillEnabled')
        const session = await create(password, {
          ...emptyData(preferences.autofillEnabled !== false),
          loginEmail: address,
        })
        await register(session, null)
        setEmail(address)
        switchTo('login')
        notify('Registration successful. Log in to continue.')
        return
      }
      let session: Session
      const source = legacy ?? existing
      if (mode === 'restore') {
        if (!file) throw new Error('Choose an encrypted VaultX backup.')
        session = await openBackup(file, resetting ? recovery : password, resetting)
      } else {
        if (!source)
          throw new Error(
            mode === 'reset' ? 'No recovery key is set up for this account.' : invalidLogin,
          )
        try {
          session = await unlock(resetting ? recovery : password, source, resetting)
        } catch (e) {
          if (mode === 'login') throw new Error(invalidLogin, { cause: e })
          throw e
        }
      }
      if (session.data.loginEmail && session.data.loginEmail !== address)
        throw new Error(mode === 'restore' ? 'Enter the original email for this backup.' : invalidLogin)
      if (mode === 'login' && (!session.data.loginEmail || legacy)) throw new Error(invalidLogin)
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
          setCode('')
          throw new Error('Invalid code. Check your authenticator and device clock.')
        }
      }
      if (mode === 'login') {
        await enter(session)
        return
      }
      const data = {
        ...session.data,
        loginEmail: address,
        gmail: mode === 'restore' ? null : session.data.gmail,
      }
      const next = resetting
        ? await create(password, { ...data, pin: null })
        : await encrypt(session.key, session.envelope, data)
      await register(next, mode === 'restore' ? null : source)
      setEmail(address)
      switchTo('login')
      notify(
        resetting
          ? 'Password reset. Log in with your new password.'
          : mode === 'link'
            ? 'Email added. Log in with your existing password.'
            : 'Backup restored. Log in to continue.',
      )
    } catch (e) {
      fail(messageOf(e))
    } finally {
      wait(false)
    }
  }
  const primary = mode === 'link' ? 'Link email' : mode === 'restore' ? 'Restore backup' : titles[mode]
  return (
    <div className="gate">
      <Header />
      <div className="gateWrap">
        <div className="gateArt desktopOnly">
          <Safe />
          <h2>Your personal vault</h2>
          <p>
            Passwords protected on this device.
            <br />
            No cloud account required.
          </p>
        </div>
        <form
          key={mode + (needsOtp ? '-code' : '')}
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
              {needsOtp ? 'Enter the six-digit code from your authenticator app.' : descriptions[mode]}
            </p>
          </div>
          {success && (
            <div role="status" className="successNote">
              <CheckCircle2 />
              {success}
            </div>
          )}
          {needsOtp ? (
            <Code value={code} onChange={setCode} />
          ) : (
            <>
              {mode === 'restore' && (
                <>
                  <label>
                    Encrypted backup
                    <input
                      type="file"
                      accept=".json"
                      required
                      onChange={(e) => pick(e.target.files?.[0] || null)}
                    />
                  </label>
                  <button
                    type="button"
                    className="textButton"
                    disabled={busy}
                    onClick={() => {
                      toggle(!useKey)
                      setPassword('')
                      setConfirm('')
                      setRecovery('')
                      fail('')
                    }}
                  >
                    {useKey ? 'Use backup password' : 'Use emailed recovery key instead'}
                  </button>
                </>
              )}
              <label>
                Email
                <div className="input iconInput">
                  <Mail />
                  <input
                    type="email"
                    aria-label="Email"
                    autoFocus={!email}
                    value={email}
                    autoComplete="off"
                    maxLength={254}
                    spellCheck={false}
                    placeholder="you@example.com"
                    onChange={(e) => {
                      setEmail(e.target.value)
                      notify('')
                    }}
                    required
                  />
                </div>
              </label>
              {resetting && (
                <Secret
                  label="Recovery key"
                  value={recovery}
                  onChange={setRecovery}
                  placeholder="Paste your emailed key"
                />
              )}
              <Secret
                key={resetting ? 'new' : 'current'}
                label={
                  resetting
                    ? 'New password'
                    : mode === 'link'
                      ? 'Existing master password'
                      : mode === 'restore'
                        ? 'Backup password'
                        : 'Password'
                }
                value={password}
                onChange={setPassword}
                autoFocus={!!email && !resetting}
                placeholder={creating ? 'At least 12 characters' : 'Enter your password'}
              />
              {creating && (
                <Secret
                  label="Confirm password"
                  value={confirm}
                  onChange={setConfirm}
                  placeholder="Repeat your password"
                />
              )}
            </>
          )}
          <Notice message={error} />
          <button className="primary" disabled={busy}>
            {busy ? 'Please wait…' : needsOtp ? 'Verify code' : primary}
            <ArrowRight />
          </button>
          {needsOtp || mode === 'restore' || mode === 'reset' ? (
            <button className="textButton" type="button" disabled={busy} onClick={() => switchTo(home)}>
              <ArrowLeft />
              Back
            </button>
          ) : (
            <>
              {mode === 'register' && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => switchTo('login')}
                >
                  Already have an account? Login
                </button>
              )}
              {mode === 'login' && (
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => switchTo('register')}
                >
                  Create a new account
                </button>
              )}
              <div className="gateLinks">
                {mode !== 'link' && (
                  <button
                    type="button"
                    className="textButton"
                    disabled={busy}
                    onClick={() => switchTo('restore')}
                  >
                    <FileUp />
                    Restore encrypted backup
                  </button>
                )}
                {mode !== 'register' && canRecover && (
                  <button
                    type="button"
                    className="textButton"
                    disabled={busy}
                    onClick={() => switchTo('reset')}
                  >
                    Forgot password?
                  </button>
                )}
              </div>
            </>
          )}
          {resetting && !needsOtp && (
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
          {mode === 'login' && !canRecover && !needsOtp && (
            <small className="recoveryHint">Set up email recovery in Settings before you need it.</small>
          )}
          {mode === 'register' && !needsOtp && (
            <p className="hint">
              <ShieldCheck />
              Local account only. No verification email is sent.
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
