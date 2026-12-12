import { useCallback, useEffect, useRef, useState } from 'react'
import { Gate } from './Components/Gate'
import { Header, messageOf, Notice } from './Components/Shared'
import { Dashboard } from './Dashboard'
import { encrypt, type Session, type Envelope } from './Services/crypto'
import { changedMessage, commit, initialize, read, storageKey } from './Services/storage'
import type { Data } from './Services/model'

export default function App() {
  const [stored, setStored] = useState<Envelope | null>()
  const [session, setSession] = useState<Session | null>(null)
  const [reason, explain] = useState('')
  const [busy, wait] = useState(false)
  const current = useRef<Session | null>(null)
  const saving = useRef(false)
  const pendingIv = useRef<string | null>(null)
  const [fatal, fail] = useState('')
  const lock = useCallback((message = '') => {
    current.current = null
    setSession(null)
    explain(message)
  }, [])
  useEffect(() => {
    if (!globalThis.chrome?.storage?.local) {
      fail('Load the built VaultX folder in Chrome Extensions.')
      return
    }
    let alive = true
    initialize()
      .then((value) => {
        if (alive) setStored(value)
      })
      .catch((e) => fail(messageOf(e)))
    const changes = (changed: { [key: string]: chrome.storage.StorageChange }, area: string) => {
      if (area !== 'local' || !changed[storageKey]) return
      const iv = (changed[storageKey].newValue as Envelope | undefined)?.iv
      if (iv && (iv === pendingIv.current || iv === current.current?.envelope.iv)) return
      lock(changedMessage)
      read()
        .then(setStored)
        .catch((e) => fail(messageOf(e)))
    }
    const channel = new BroadcastChannel('vaultx-lock')
    channel.onmessage = () => lock()
    chrome.storage.onChanged.addListener(changes)
    return () => {
      alive = false
      channel.close()
      chrome.storage.onChanged.removeListener(changes)
    }
  }, [lock])
  const minutes = session?.data.minutes
  useEffect(() => {
    if (!minutes) return
    const idle = minutes * 60000
    let last = Date.now()
    let timer = window.setTimeout(expire, idle)
    function expire() {
      lock('Locked after inactivity.')
    }
    function check() {
      if (Date.now() - last >= idle) expire()
    }
    function activity(e: Event) {
      if (Date.now() - last >= idle) {
        e.stopImmediatePropagation()
        e.preventDefault()
        expire()
        return
      }
      last = Date.now()
      clearTimeout(timer)
      timer = window.setTimeout(expire, idle)
    }
    function hide() {
      lock()
    }
    const events = ['keydown', 'pointerdown', 'wheel', 'input']
    events.forEach((name) => window.addEventListener(name, activity, true))
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => {
      clearTimeout(timer)
      events.forEach((name) => window.removeEventListener(name, activity, true))
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('focus', check)
    }
  }, [minutes, lock])

  function lockAll() {
    lock()
    const channel = new BroadcastChannel('vaultx-lock')
    channel.postMessage('lock')
    channel.close()
  }
  async function enter(next: Session, write: boolean) {
    if (write) {
      pendingIv.current = next.envelope.iv
      try {
        await commit(stored ?? null, next.envelope)
      } finally {
        pendingIv.current = null
      }
    } else if ((await read())?.iv !== next.envelope.iv) throw new Error(changedMessage)
    current.current = next
    setStored(next.envelope)
    setSession(next)
    explain('')
  }
  async function update(value: Data | Session) {
    if (!session || current.current !== session || saving.current)
      throw new Error('The vault changed. Try again.')
    saving.current = true
    wait(true)
    try {
      const next = 'envelope' in value ? value : await encrypt(session.key, session.envelope, value)
      if (current.current !== session) throw new Error(changedMessage)
      pendingIv.current = next.envelope.iv
      await commit(session.envelope, next.envelope)
      setStored(next.envelope)
      if (current.current === session) {
        current.current = next
        setSession(next)
      }
    } catch (e) {
      if (messageOf(e) === changedMessage) {
        lock(changedMessage)
        setStored(await read())
      }
      throw e
    } finally {
      saving.current = false
      pendingIv.current = null
      wait(false)
    }
  }
  if (fatal || stored === undefined)
    return (
      <>
        <Header />
        <div className="loading">
          {fatal ? (
            <>
              <Notice message={fatal} />
              <button className="secondary" onClick={() => location.reload()}>
                Retry
              </button>
            </>
          ) : (
            'Opening VaultX…'
          )}
        </div>
      </>
    )
  if (!session) return <Gate key={stored?.iv ?? 'new'} stored={stored} enter={enter} reason={reason} />
  return <Dashboard session={session} lock={lockAll} update={update} busy={busy} />
}
