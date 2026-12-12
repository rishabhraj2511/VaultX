import { useCallback, useEffect, useRef, useState } from 'react'
import { Gate } from './Components/Gate'
import { Header, messageOf, Notice } from './Components/Shared'
import { Dashboard } from './Dashboard'
import { encrypt, type Session, type Envelope } from './Services/crypto'
import {
  changedMessage,
  commit,
  initialize,
  read,
  storageKey,
  lookup,
  contains,
  parseStored,
  type Stored,
} from './Services/storage'
import type { Data } from './Services/model'

export default function App() {
  const [stored, setStored] = useState<Stored>()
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
      try {
        const value = changed[storageKey].newValue
        const next = value === undefined ? null : parseStored(value)
        if (pendingIv.current && contains(next, pendingIv.current)) return
        if (current.current && !contains(next, current.current.envelope.iv)) lock(changedMessage)
        setStored(next)
      } catch (e) {
        lock()
        fail(messageOf(e))
      }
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
  async function register(next: Session, previous: Envelope | null) {
    pendingIv.current = next.envelope.iv
    try {
      setStored(await commit(next.data.loginEmail!, previous, next.envelope))
      explain('')
    } catch (e) {
      if (messageOf(e) === changedMessage) setStored(await read())
      throw e
    } finally {
      pendingIv.current = null
    }
  }
  async function enter(next: Session) {
    const latest = await read()
    const email = next.data.loginEmail
    if (!email || (await lookup(latest, email))?.iv !== next.envelope.iv) throw new Error(changedMessage)
    current.current = next
    setStored(latest)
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
      if (!session.data.loginEmail || next.data.loginEmail !== session.data.loginEmail)
        throw new Error(changedMessage)
      setStored(await commit(session.data.loginEmail, session.envelope, next.envelope))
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
  if (!session) return <Gate stored={stored} enter={enter} register={register} reason={reason} />
  return <Dashboard session={session} lock={lockAll} update={update} busy={busy} />
}
