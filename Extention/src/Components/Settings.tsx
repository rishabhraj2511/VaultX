import { useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArchiveRestore,
  Download,
  Fingerprint,
  FolderCog,
  HardDrive,
  KeyRound,
  Mail,
  MousePointerClick,
  ShieldCheck,
  Timer,
  Smartphone,
  Inbox,
} from 'lucide-react'
import { type Data, mergeBackup } from '../Services/model'
import { create, makePin, openBackup, unlock, type Session } from '../Services/crypto'
import { newSeed, otpUri, verifyCode } from '../Services/authenticator'
import { GoogleSetup } from './GoogleSetup'
import { ActionRow, Code, Notice, Secret, Toggle, messageOf } from './Shared'
import { checkNewSecret } from './Gate'

export type Setting = 'pin' | 'password' | 'restore' | 'auth' | 'mail' | 'recovery'
export const settingNames = {
  pin: 'Password PIN',
  password: 'Change login password',
  restore: 'Import encrypted backup',
  auth: 'Two-factor authentication',
  mail: 'Gmail OTP assistant',
  recovery: 'Email recovery',
}

export function Settings({
  data,
  open,
  save,
  vaults,
  backup,
  busy,
}: {
  data: Data
  open: (name: Setting) => void
  save: (d: Data) => void
  vaults: () => void
  backup: () => void
  busy: boolean
}) {
  return (
    <div className="narrow">
      <div className="pageTitle">
        <h1>Settings</h1>
        <HardDrive className="accentText" />
      </div>
      <h3>Protection</h3>
      <div className="panel">
        <ActionRow title="Auto-lock" note="After inactivity" icon={<Timer />}>
          <select
            aria-label="Auto-lock"
            value={data.minutes}
            disabled={busy}
            onChange={(e) => save({ ...data, minutes: +e.target.value })}
          >
            {[1, 5, 15, 30].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </select>
        </ActionRow>
        <ActionRow
          title="Password PIN"
          note={data.pin ? 'On · Change or remove PIN' : 'Off · Require a PIN for sensitive actions'}
          icon={<Fingerprint />}
          onClick={() => open('pin')}
        />
        <ActionRow
          title="Two-factor authentication"
          note={data.otpSeed ? 'On · Local authenticator' : 'Off · Use an authenticator app'}
          icon={<Smartphone />}
          onClick={() => open('auth')}
        />
        <ActionRow
          title="Change login password"
          note={data.loginEmail || 'Your local account'}
          icon={<KeyRound />}
          onClick={() => open('password')}
        />
        <ActionRow
          title="Email recovery"
          note={data.recoveryEmail || 'Off · Send a recovery key to Gmail'}
          icon={<Mail />}
          onClick={() => open('recovery')}
        />
      </div>
      <h3>Sign-in tools</h3>
      <div className="panel">
        <ActionRow
          title="Click to fill"
          note="Only on matching HTTPS sites"
          icon={<MousePointerClick />}
        >
          <Toggle
            label="Click to fill"
            checked={data.autofill}
            disabled={busy}
            onChange={(autofill) => save({ ...data, autofill })}
          />
        </ActionRow>
        <ActionRow
          title="Gmail OTP assistant"
          note={data.gmail ?? 'Connect your Google account'}
          icon={<Inbox />}
          onClick={() => open('mail')}
        />
      </div>
      <h3>Vault & backups</h3>
      <div className="panel">
        <ActionRow
          title="Manage vaults"
          note="Organize your logins"
          icon={<FolderCog />}
          onClick={vaults}
        />
        <ActionRow
          title="Export encrypted backup"
          note="Save a protected copy to a file"
          icon={<Download />}
          onClick={backup}
        />
        <ActionRow
          title="Import encrypted backup"
          note="Merge logins without replacing existing ones"
          icon={<ArchiveRestore />}
          onClick={() => open('restore')}
        />
      </div>
      <p className="hint">
        <ShieldCheck />
        Removing VaultX erases local data. Keep a separate encrypted backup and its password.
      </p>
    </div>
  )
}

export function SettingForm({
  kind,
  session,
  finish,
  onBusy,
}: {
  kind: Setting
  session: Session
  onBusy: (value: boolean) => void
  finish: (s: Session | Data, msg: string) => Promise<void>
}) {
  const { data } = session
  const [secret, setSecret] = useState('')
  const [next, change] = useState('')
  const [repeat, confirm] = useState('')
  const [code, setCode] = useState('')
  const [seed] = useState(newSeed)
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [file, select] = useState<File | null>(null)
  const [removing, remove] = useState(false)
  const [needCode, ask] = useState(false)
  if (kind === 'mail' || kind === 'recovery')
    return <GoogleSetup kind={kind} session={session} finish={finish} onBusy={onBusy} />
  async function submit() {
    if (busy) return
    fail('')
    wait(true)
    onBusy(true)
    try {
      if (kind === 'restore') {
        if (!file) throw new Error('Choose a backup.')
        const other = (await openBackup(file, secret)).data
        if (other.otpSeed) {
          if (!needCode) {
            ask(true)
            return
          }
          if (!(await verifyCode(other.otpSeed, code)))
            throw new Error('Enter a valid code for the backup.')
        }
        const merged = mergeBackup(data, other)
        return await finish(
          merged,
          'Imported ' + (merged.items.length - data.items.length) + ' new logins',
        )
      }
      await unlock(secret, session.envelope)
      if (kind === 'auth') {
        if (!(await verifyCode(data.otpSeed || seed, code)))
          throw new Error('Check the six-digit authenticator code.')
        return await finish(
          { ...data, otpSeed: data.otpSeed ? null : seed },
          data.otpSeed ? 'Authenticator removed' : 'Authenticator enabled',
        )
      }
      if (kind === 'pin') {
        if (!removing && (next !== repeat || !/^\d{6}$/.test(next)))
          throw new Error('Enter the same six-digit PIN twice.')
        return await finish(
          { ...data, pin: removing ? null : await makePin(next) },
          removing ? 'PIN removed' : 'PIN saved',
        )
      }
      if (kind === 'password') {
        checkNewSecret(next, repeat)
        if (next === secret) throw new Error('Choose a different login password.')
        return await finish(await create(next, data), 'Login password changed')
      }
    } catch (e) {
      fail(messageOf(e))
    } finally {
      wait(false)
      onBusy(false)
    }
  }
  const canRemove = kind === 'pin' && data.pin
  return (
    <form
      className="stack"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      {kind === 'restore' && (
        <>
          <p>
            Exact duplicates are skipped. Existing logins, your login password and settings are kept.
          </p>
          <label>
            Backup file
            <input
              type="file"
              required
              accept=".json"
              onChange={(e) => {
                select(e.target.files?.[0] ?? null)
                ask(false)
              }}
            />
          </label>
          {needCode && <Code value={code} onChange={setCode} />}
        </>
      )}
      {kind === 'auth' &&
        (data.otpSeed ? (
          <p>Confirm your password and current code to turn off the authenticator.</p>
        ) : (
          <>
            <p>
              Scan with your authenticator, then enter its code. Keep a private copy of the setup key.
              This is a local check, so it cannot protect a copied file from someone who knows the master
              password.
            </p>
            <div className="qr">
              <QRCodeSVG value={otpUri(seed)} size={132} marginSize={3} />
            </div>
            <code className="seed">{seed}</code>
          </>
        ))}
      {kind === 'password' && (
        <p>
          Old backups still need their original password. Set up email recovery again after this change.
        </p>
      )}
      {kind === 'pin' && (
        <p>
          {removing
            ? 'Remove PIN protection for this vault?'
            : 'Ask before revealing, copying, editing, filling or deleting a login. Three incorrect attempts lock the vault.'}
        </p>
      )}
      <Secret
        label={kind === 'restore' ? 'Backup password' : 'Current VaultX password'}
        value={secret}
        onChange={setSecret}
      />
      {kind === 'auth' && <Code value={code} onChange={setCode} />}
      {!removing && (kind === 'password' || kind === 'pin') && (
        <>
          <Secret
            pin={kind === 'pin'}
            label={kind === 'pin' ? 'New PIN' : 'New password'}
            value={next}
            onChange={change}
            placeholder={kind === 'pin' ? 'Six digits' : 'At least 12 characters'}
          />
          <Secret
            pin={kind === 'pin'}
            label={kind === 'pin' ? 'Confirm PIN' : 'Confirm new password'}
            value={repeat}
            onChange={confirm}
            placeholder="Repeat to confirm"
          />
        </>
      )}
      <Notice message={error} />
      <button className={removing ? 'danger' : 'primary'} disabled={busy}>
        {busy
          ? 'Working…'
          : removing
            ? 'Confirm removal'
            : kind === 'auth'
              ? data.otpSeed
                ? 'Disable authenticator'
                : 'Enable authenticator'
              : kind === 'restore'
                ? 'Import logins'
                : 'Save changes'}
      </button>
      {canRemove && (
        <button
          type="button"
          disabled={busy}
          className="textButton"
          onClick={() => {
            remove(!removing)
            fail('')
          }}
        >
          {removing ? 'Go back' : 'Remove PIN'}
        </button>
      )}
    </form>
  )
}
