import { useEffect, useState } from 'react'
import { Mail, RefreshCw } from 'lucide-react'
import { checkInbox, type MailCode } from '../Services/google'
import { fillCode, type Target } from '../Services/autofill'
import { IconButton, messageOf } from './Shared'

export function Inbox({
  email,
  account,
  target,
  copy,
  notify,
  guard,
}: {
  email: string
  account: string
  target: Target | null
  copy: (c: string) => void
  notify: (msg: string) => void
  guard: (fn: () => void) => void
}) {
  const [match, show] = useState<MailCode | null>(null)
  const [error, fail] = useState(false)
  const [busy, wait] = useState(false)
  const [refresh, reload] = useState(0)
  useEffect(() => {
    let alive = true
    let loading = false
    let paused = false
    async function run() {
      if (paused || loading || document.hidden) return
      loading = true
      wait(true)
      try {
        const result = await checkInbox(email, account)
        if (alive) {
          show(result)
          fail(false)
        }
      } catch {
        if (alive) {
          paused = true
          fail(true)
          show(null)
        }
      } finally {
        loading = false
        if (alive) wait(false)
      }
    }
    void run()
    const timer = setInterval(() => {
      if (alive) void run()
    }, 20000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [email, account, refresh])
  useEffect(() => {
    if (!match) return
    const timer = setTimeout(() => show(null), Math.max(0, match.expires - Date.now()))
    return () => clearTimeout(timer)
  }, [match])
  function applyCode(toForm: boolean) {
    guard(() => {
      if (!match || match.expires <= Date.now()) {
        notify('Code expired. Check Gmail again.')
        return
      }
      if (target && toForm) {
        void fillCode(target, match.code)
          .then(() => notify('Code filled'))
          .catch((e) => notify(messageOf(e)))
      } else copy(match.code)
    })
  }
  return (
    <div className="inbox">
      <div className="between">
        <Mail />
        <div className="grow ellipsis">
          {match
            ? 'Recent OTP · ' + match.from
            : error
              ? 'Reconnect Gmail in Settings'
              : busy
                ? 'Checking Gmail…'
                : 'No recent Gmail code'}
        </div>
        <IconButton label="Refresh Gmail" disabled={busy} action={() => reload(refresh + 1)}>
          <RefreshCw />
        </IconButton>
      </div>
      {match && (
        <div className="stack">
          <small>
            Only use this code if you requested it.
            {target ? ' Check the destination before filling.' : ''}
          </small>
          <div className="actions">
            <button className="secondary" onClick={() => applyCode(false)}>
              Copy code
            </button>
            {target && (
              <button className="primary" onClick={() => applyCode(true)}>
                Fill on {new URL(target.origin).host}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
