import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  ArrowUpRight,
  Check,
  Eye,
  EyeOff,
  Expand,
  HardDrive,
  KeyRound,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react'
import { strength, type Login } from '../Services/model'

export const full = new URLSearchParams(location.search).get('view') === 'full'
document.body.className = full ? 'full' : 'popup'

export function Brand({ email }: { email?: string }) {
  return (
    <div className="brand">
      <img src="./logo.svg" width="35" height="35" alt="" />
      <span className="brandName">
        VaultX
        <small className="ellipsis" title={email}>
          {email || 'Personal vault'}
        </small>
      </span>
    </div>
  )
}
export function IconButton({
  label,
  action,
  children,
  extra = '',
  disabled = false,
}: {
  label: string
  action: () => void
  children: ReactNode
  extra?: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={action}
      disabled={disabled}
      className={'icon ' + extra}
    >
      {children}
    </button>
  )
}

export function expand(destination?: 'mail' | 'recovery') {
  const query = destination ? '&settings=' + destination : ''
  void chrome.tabs.create({ url: chrome.runtime.getURL('index.html?view=full' + query) })
}

export function Header({ lock, email }: { lock?: () => void; email?: string }) {
  return (
    <header>
      <Brand email={email} />
      <div className="grow" />

      {!full && (
        <IconButton label="Open in a full tab" action={() => expand()}>
          <Expand />
        </IconButton>
      )}
      {lock && (
        <button type="button" className="logout" onClick={lock}>
          <LogOut />
          Log out
        </button>
      )}
    </header>
  )
}
export function Device() {
  return (
    <div className="device">
      <HardDrive />
      <span>
        <strong>On this device</strong>
        <small>Encrypted local storage</small>
      </span>
    </div>
  )
}
export function Notice({ message }: { message: string }) {
  return message ? (
    <div className="notice" role="alert">
      {message}
    </div>
  ) : null
}
export function messageOf(e: unknown) {
  return e instanceof Error && !(e instanceof DOMException)
    ? e.message
    : 'Could not complete this action. Please try again.'
}
export function Strength({ value }: { value: string }) {
  const rating = strength(value)
  return (
    <div className={'meter ' + (value ? rating : '')}>
      <i />
      <i />
      <i />
      <span>{value ? rating : '12+ characters'}</span>
    </div>
  )
}
export function Secret({
  label,
  value,
  onChange,
  placeholder = 'Enter password',
  autoFocus = false,
  pin = false,
  limit = 1024,
  required = true,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
  pin?: boolean
  limit?: number
  required?: boolean
}) {
  const [visible, show] = useState(false)
  return (
    <div className="field">
      <span>{label}</span>
      <div className="input iconInput">
        <KeyRound />
        <input
          aria-label={label}
          type={visible ? 'text' : 'password'}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus}
          required={required}
          placeholder={placeholder}
          value={value}
          inputMode={pin ? 'numeric' : undefined}
          maxLength={pin ? 6 : limit}
          onChange={(e) => onChange(pin ? e.target.value.replace(/\D/g, '') : e.target.value)}
        />
        <IconButton action={() => show(!visible)} label={visible ? 'Hide ' + label : 'Show ' + label}>
          {visible ? <EyeOff /> : <Eye />}
        </IconButton>
      </div>
    </div>
  )
}
export function Code({
  label = 'Authenticator code',
  value,
  onChange,
}: {
  label?: string
  value: string
  onChange: (v: string) => void
}) {
  return (
    <label>
      {label}
      <input
        className="code"
        autoComplete="one-time-code"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        placeholder="000000"
        inputMode="numeric"
        maxLength={6}
        required
        pattern="[0-9]{6}"
      />
    </label>
  )
}
export function Modal({
  title,
  children,
  close,
  busy = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  busy?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <div className="modalTitle">
        <h2>{title}</h2>
        <IconButton label="Close" action={close} disabled={busy}>
          <X />
        </IconButton>
      </div>
      <div className="dialogBody">{children}</div>
    </dialog>
  )
}
export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string
  checked: boolean
  onChange: (v: boolean) => void
  disabled?: boolean
}) {
  return (
    <button
      className="toggle"
      role="switch"
      type="button"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      disabled={disabled}
    >
      <i>{checked && <Check size={11} />}</i>
    </button>
  )
}

export function Avatar({ item }: { item: Login }) {
  const first = Array.from(item.title.trim())[0]?.toUpperCase()
  const color = Array.from(item.title).reduce((n, c) => n + c.charCodeAt(0), 0) % 7
  return (
    <span className={'avatar a' + color} aria-hidden="true">
      {first}
    </span>
  )
}

export function Safe() {
  return (
    <div className="safe" aria-hidden="true">
      <svg viewBox="0 0 340 154" fill="none">
        <defs>
          <linearGradient id="side" x1="0" x2="1" y2=".2">
            <stop stopColor="#7768c6" />
            <stop offset="1" stopColor="#312654" />
          </linearGradient>
          <linearGradient id="metal" x2=".85" y2="1">
            <stop stopColor="#e4dbff" />
            <stop offset=".18" stopColor="#a684ff" />
            <stop offset=".57" stopColor="#663aca" />
            <stop offset="1" stopColor="#a87cff" />
          </linearGradient>
          <linearGradient id="door" x2=".45" y2="1">
            <stop stopColor="#423766" />
            <stop offset="1" stopColor="#171329" />
          </linearGradient>
          <radialGradient id="glow">
            <stop stopColor="#8b5cf6" stopOpacity=".28" />
            <stop offset="1" stopColor="#9867fd" stopOpacity="0" />
          </radialGradient>
        </defs>
        <ellipse cx="170" cy="80" rx="167" ry="80" fill="url(#glow)" />
        <g stroke="#bda2ff" strokeOpacity=".29" transform="rotate(-12 170 78)">
          <ellipse cx="170" cy="78" rx="145" ry="39" strokeDasharray="3 5" />
          <ellipse cx="170" cy="78" rx="122" ry="32" />
          <circle cx="49" cy="73" r="3" fill="#b697ff" />
          <circle cx="277" cy="96" r="2.5" fill="#b697ff" />
        </g>
        <g className="float">
          <path
            d="M124 32Q125 23 141 20L210 13Q218 12 227 19L239 28V108Q239 116 228 120L202 132 126 112Z"
            fill="url(#side)"
            stroke="#ac95fe"
          />
          <path d="M131 24L210 13Q218 12 227 19L238 28 211 34Z" fill="#d0c1ff" fillOpacity=".55" />
          <g transform="matrix(1 .1 0 1 115 21)">
            <rect width="105" height="102" rx="15" fill="url(#metal)" stroke="#e0d2ff" />
            <rect
              x="6"
              y="6"
              width="93"
              height="90"
              rx="11"
              fill="url(#door)"
              stroke="#302457"
              strokeWidth="2"
            />
            <rect x="12" y="12" width="81" height="78" rx="8" stroke="#8775b6" />
            <path d="M10 24V37M10 64V77" stroke="#ccb8ff" strokeWidth="6" strokeLinecap="round" />
            <circle cx="54" cy="51" r="27" fill="#130f23" stroke="#66578c" strokeWidth="2" />
            <circle cx="54" cy="51" r="23" stroke="#ddceff" strokeDasharray="1.6 4.42" strokeWidth="3" />
            <circle cx="54" cy="51" r="17.5" fill="url(#metal)" />
            <path d="M51.5 52a5 5 0 1 1 5 0l2 8h-9z" fill="#302356" />
          </g>
          <g fill="#e3d4ff">
            <path d="M87 23l2 7 7 2-7 2-2 7-2-7-7-2 7-2zM269 46l1.4 5 5 1.4-5 1.4-1.4 5-1.4-5-5-1.4 5-1.4zM94 109l1 4 4 1-4 1-1 4-1-4-4-1 4-1z" />
          </g>
        </g>
      </svg>
    </div>
  )
}
export function LocalNote() {
  return (
    <p className="hint">
      <ShieldCheck />
      Your logins stay encrypted on this device.
    </p>
  )
}
export function ActionRow({
  icon,
  title,
  note,
  onClick,
  children,
}: {
  icon: ReactNode
  title: string
  note: string
  onClick?: () => void
  children?: ReactNode
}) {
  const content = (
    <>
      <span className="rowIcon">{icon}</span>
      <span className="grow">
        <strong>{title}</strong>
        <small>{note}</small>
      </span>
      {children || <ArrowUpRight />}
    </>
  )
  return onClick ? (
    <button className="actionRow" type="button" onClick={onClick}>
      {content}
    </button>
  ) : (
    <div className="actionRow">{content}</div>
  )
}
