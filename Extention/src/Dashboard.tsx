import { useState, useEffect, useRef, useMemo } from 'react'
import {
  Check,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  FolderClosed,
  Folders,
  Globe,
  KeyRound,
  LogOut,
  LayoutDashboard,
  Pencil,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  Trash2,
  WandSparkles,
  X,
  SearchX,
  MousePointerClick,
  ShieldAlert,
  History,
  ArrowDownAZ,
  Fingerprint,
  ChevronLeft,
} from 'lucide-react'
import {
  Brand,
  Device,
  Header,
  IconButton,
  Modal,
  Notice,
  Safe,
  Avatar,
  Secret,
  full,
  messageOf,
} from './Components/Shared'
import { Editor, VaultManager } from './Components/Editor'
import { Settings, SettingForm, settingNames, type Setting } from './Components/Settings'
import { Inbox } from './Components/Inbox'
import { Overview } from './Components/Overview'
import { Generator } from './Components/Generator'
import { makePin, type Session } from './Services/crypto'
import { download } from './Services/storage'
import { currentSite, fill, type Target } from './Services/autofill'
import { health, matchesSite, strength, type Data, type Login } from './Services/model'

const navigation = [
  ['Overview', LayoutDashboard],
  ['Vaults', Folders],
  ['Credentials', KeyRound],
  ['Generator', WandSparkles],
  ['Security', ShieldCheck],
  ['Settings', Settings2],
] as const
type Page = (typeof navigation)[number][0]
type Dialog =
  | { type: 'editor'; item: Login }
  | { type: 'delete'; item: Login }
  | { type: 'vaults' }
  | { type: 'settings'; kind: Setting }
type Props = {
  session: Session
  update: (next: Session | Data) => Promise<void>
  busy: boolean
  lock: () => void
}

export function Dashboard({ session, update, busy, lock }: Props) {
  const { data } = session
  const { items, vaults } = data
  const targetSetting = new URLSearchParams(location.search).get('settings')
  const entry = full && (targetSetting === 'mail' || targetSetting === 'recovery') ? targetSetting : null
  const [page, setPage] = useState<Page>(entry ? 'Settings' : 'Overview')
  const [query, search] = useState('')
  const [vault, filter] = useState('')
  const [stars, starred] = useState(false)
  const [az, sort] = useState(false)
  const [selected, select] = useState('')
  const [visible, show] = useState('')
  const [dialog, modal] = useState<Dialog | null>(entry ? { type: 'settings', kind: entry } : null)
  const [target, setTarget] = useState<Target | null>(null)
  const [toast, say] = useState('')
  const [error, fail] = useState('')
  const [guarded, ask] = useState<(() => void) | null>(null)
  const [pin, inputPin] = useState('')
  const [attempts, count] = useState(0)
  const [checking, waiting] = useState(false)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [narrow, size] = useState(() => !full || window.innerWidth < 940)
  const input = useRef<HTMLInputElement>(null)
  const main = useRef<HTMLElement>(null)
  const report = useMemo(() => health(items), [items])
  const results = useMemo(() => {
    const term = query.toLowerCase().trim()
    return items
      .filter(
        (x) =>
          (!vault || x.vaultId === vault) &&
          (!stars || x.favorite) &&
          [x.title, x.username, x.website].some((text) => text.toLowerCase().includes(term)),
      )
      .sort((a, b) => {
        const match = (x: Login) => (target && data.autofill && matchesSite(x, target.origin) ? 1 : 0)
        return match(b) - match(a) || (az ? a.title.localeCompare(b.title) : b.updated - a.updated)
      })
  }, [query, vault, stars, items, az, target, data.autofill])
  const active = results.find((x) => x.id === selected) ?? (narrow ? null : results[0])
  const opened = !!active && narrow
  useEffect(() => {
    if (full && location.search.includes('settings=')) history.replaceState(null, '', '?view=full')
    if (!full)
      void currentSite()
        .then(setTarget)
        .catch(() => setTarget(null))
    const resize = () => size(!full || window.innerWidth < 940)
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => say(''), 2700)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    if (!visible) return
    const hide = () => show('')
    const timer = setTimeout(hide, 20000)
    window.addEventListener('blur', hide)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('blur', hide)
    }
  }, [visible])
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (dialog || guarded) return
      if (e.key === 'Escape') {
        show('')
        select('')
        search('')
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
        e.preventDefault()
        go('Credentials')
        setTimeout(() => input.current?.focus(), 0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dialog, guarded])
  function go(to: Page) {
    setPage(to)
    select('')
    show('')
    main.current?.scrollTo(0, 0)
  }
  function clear() {
    search('')
    filter('')
    starred(false)
    select('')
    show('')
  }
  function open(item: Login) {
    show('')
    select(item.id)
    if (narrow) main.current?.scrollTo(0, 0)
  }
  function close() {
    modal(null)
    fail('')
    ask(null)
    inputPin('')
  }
  function edit(item: Login) {
    show('')
    fail('')
    modal({ type: 'editor', item })
  }
  function add(password = '') {
    edit({
      title: '',
      username: '',
      website: target?.origin || '',
      password,
      notes: '',
      id: crypto.randomUUID(),
      updated: 0,
      vaultId: vault || vaults[0].id,
      favorite: false,
    })
  }
  function protect(action: () => void) {
    if (data.pin) {
      fail('')
      ask(() => action)
      inputPin('')
    } else action()
  }
  async function verify() {
    if (!data.pin || !guarded || checking) return
    waiting(true)
    try {
      const result = await makePin(pin, data.pin.salt)
      if (result.hash !== data.pin.hash) {
        if (attempts >= 2) {
          lock()
          return
        }
        count(attempts + 1)
        inputPin('')
        fail('Incorrect PIN. Attempts left · ' + (2 - attempts))
        return
      }
      const action = guarded
      count(0)
      close()
      action()
    } catch (e) {
      fail(messageOf(e))
    } finally {
      waiting(false)
    }
  }
  async function copy(value: string, name = 'Password') {
    try {
      await navigator.clipboard.writeText(value)
      say(name + ' copied to clipboard')
    } catch {
      say('Clipboard unavailable. Keep VaultX focused and try again.')
    }
  }
  async function save(next: Data | Session, msg: string) {
    await update(next)
    close()
    say(msg)
  }
  function write(next: Data, msg: string, done?: () => void) {
    void save(next, msg)
      .then(done)
      .catch((e) => (dialog ? fail(messageOf(e)) : say(messageOf(e))))
  }
  function upsert(x: Login) {
    write({ ...data, items: [x, ...items.filter((i) => i.id !== x.id)] }, 'Login saved', () => {
      clear()
      go('Credentials')
      if (!narrow) select(x.id)
    })
  }
  function favorite(x: Login) {
    write(
      { ...data, items: items.map((i) => (i.id === x.id ? { ...i, favorite: !i.favorite } : i)) },
      x.favorite ? 'Removed from favorites' : 'Added to favorites',
    )
  }
  function runFill(x: Login) {
    if (target)
      protect(() => {
        void fill(target, x)
          .then(() => say('Login filled'))
          .catch((e) => say(messageOf(e)))
      })
  }
  function manage() {
    modal({ type: 'vaults' })
  }
  function row(x: Login, risk = false) {
    const canFill = target && data.autofill && matchesSite(x, target.origin)
    return (
      <div className={'loginRow ' + (!risk && active?.id === x.id ? 'active' : '')} key={x.id}>
        <button
          className="loginTitle"
          onClick={() => {
            if (risk) {
              clear()
              go('Credentials')
            }
            open(x)
          }}
        >
          <Avatar item={x} />
          <span className="grow">
            <strong>
              {x.title}
              {x.favorite && <Star className="gold" size={13} fill="currentColor" />}
            </strong>
            <small>{x.username || x.website || 'No username'}</small>
          </span>
        </button>
        {risk ? (
          <small className="risk">
            {[report.weak.includes(x) && 'Weak', report.reused.includes(x) && 'Reused']
              .filter(Boolean)
              .join(' · ')}
          </small>
        ) : (
          <>
            {canFill && (
              <button className="mini" onClick={() => runFill(x)}>
                Fill
              </button>
            )}
            <IconButton
              action={() => protect(() => void copy(x.password))}
              label={'Copy password for ' + x.title}
            >
              <Copy />
            </IconButton>
          </>
        )}
        <IconButton
          label={'Open ' + x.title}
          action={() => {
            if (risk) {
              clear()
              go('Credentials')
            }
            open(x)
          }}
        >
          <ChevronRight />
        </IconButton>
      </div>
    )
  }
  function detail(x: Login) {
    const revealed = visible === x.id
    return (
      <section className="detail panel">
        <div className="detailTop">
          <div className="between">
            {narrow ? (
              <button
                className="textButton"
                onClick={() => {
                  select('')
                  show('')
                }}
              >
                <ChevronLeft />
                Back
              </button>
            ) : (
              <small>Login details</small>
            )}
            <div className="tools">
              <IconButton
                action={() => favorite(x)}
                label={x.favorite ? 'Unfavorite' : 'Favorite'}
                extra={x.favorite ? 'gold' : ''}
              >
                <Star fill={x.favorite ? 'currentColor' : 'none'} />
              </IconButton>
              <IconButton label="Edit login" action={() => protect(() => edit(x))}>
                <Pencil />
              </IconButton>
              <IconButton
                label="Delete login"
                action={() => protect(() => modal({ type: 'delete', item: x }))}
              >
                <Trash2 />
              </IconButton>
            </div>
          </div>
          <Avatar item={x} />
          <h2>{x.title}</h2>
          <span className="tag">
            <FolderClosed />
            {vaults.find((v) => v.id === x.vaultId)?.name}
          </span>
        </div>
        <div className="info">
          <div className="grow">
            <small>Username or email</small>
            <span>{x.username || '—'}</span>
          </div>
          {x.username && (
            <IconButton label="Copy username" action={() => void copy(x.username, 'Username')}>
              <Copy />
            </IconButton>
          )}
        </div>
        <div className="info">
          <div className="grow">
            <small>
              Password · <span className={strength(x.password)}>{strength(x.password)}</span>
            </small>
            <code>{revealed ? x.password : '••••••••••••'}</code>
          </div>
          <IconButton
            label={revealed ? 'Hide password' : 'Reveal password'}
            action={() => (revealed ? show('') : protect(() => show(x.id)))}
          >
            {revealed ? <EyeOff /> : <Eye />}
          </IconButton>
          <IconButton label="Copy password" action={() => protect(() => void copy(x.password))}>
            <Copy />
          </IconButton>
        </div>
        {x.website && (
          <div className="info">
            <div className="grow">
              <small>Website</small>
              <span>{x.website}</span>
            </div>
            <IconButton label="Copy website" action={() => void copy(x.website, 'Website')}>
              <Globe />
            </IconButton>
          </div>
        )}
        {x.notes && (
          <div className="info">
            <div className="grow">
              <small>Notes</small>
              {revealed ? (
                <span>{x.notes}</span>
              ) : (
                <button className="textButton" onClick={() => protect(() => show(x.id))}>
                  Reveal password & notes
                </button>
              )}
            </div>
          </div>
        )}
        {target && data.autofill && matchesSite(x, target.origin) && (
          <button className="primary fillButton" onClick={() => runFill(x)}>
            <MousePointerClick />
            Fill on {new URL(target.origin).hostname}
          </button>
        )}
        <small className="timestamp">
          Updated{' '}
          {new Date(x.updated).toLocaleDateString(undefined, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </small>
      </section>
    )
  }
  const nav = (
    <nav aria-label="Vault navigation">
      {navigation.map(([label, Icon]) => (
        <button
          key={label}
          className={page === label ? 'chosen' : ''}
          aria-current={page === label ? 'page' : undefined}
          onClick={() => {
            if (label === 'Vaults') {
              manage()
              return
            }
            if (label === 'Credentials') clear()
            go(label)
          }}
        >
          <Icon />
          {label}
        </button>
      ))}
    </nav>
  )
  return (
    <div className="app">
      <aside>
        <Brand email={data.loginEmail} />
        {nav}
        <div className="between">
          <h3>My vaults</h3>
          <IconButton label="Manage vaults" action={manage}>
            <Folders />
          </IconButton>
        </div>
        <div className="folderList">
          {vaults.map((v) => (
            <button
              key={v.id}
              className={vault === v.id && page === 'Credentials' ? 'chosen' : ''}
              onClick={() => {
                clear()
                go('Credentials')
                filter(v.id)
              }}
            >
              <FolderClosed />
              <span className="grow ellipsis">{v.name}</span>
              <small>{items.filter((x) => x.vaultId === v.id).length}</small>
            </button>
          ))}
        </div>
        <div className="grow" />
        <Device />
        <button className="logout" onClick={lock}>
          <LogOut />
          Log out
        </button>
      </aside>
      <Header lock={lock} email={data.loginEmail} />
      {nav}
      <main ref={main} key={page}>
        {page === 'Overview' && (
          <>
            {data.gmail && (
              <Inbox
                email={data.gmail}
                account={session.envelope.salt}
                target={data.autofill ? target : null}
                copy={(v) => void copy(v, 'Code')}
                notify={say}
                guard={protect}
              />
            )}
            <Overview
              data={data}
              score={report.percent}
              manage={manage}
              credentials={() => {
                clear()
                go('Credentials')
              }}
              security={() => go('Security')}
              add={() => add()}
              generate={() => go('Generator')}
            />
          </>
        )}
        {page === 'Credentials' && (
          <>
            {!opened && (
              <div className="pageTitle">
                <h1>
                  Credentials <span className="count">{items.length}</span>
                </h1>
                <button className="primary" onClick={() => add()}>
                  <Plus />
                  Add login
                </button>
              </div>
            )}
            <div className={'split ' + (!active ? 'noSelection' : '')}>
              {!opened && (
                <div className="logins">
                  {data.gmail && (
                    <Inbox
                      email={data.gmail}
                      account={session.envelope.salt}
                      target={data.autofill ? target : null}
                      copy={(v) => void copy(v, 'Code')}
                      notify={say}
                      guard={protect}
                    />
                  )}
                  <div className="input iconInput search">
                    <Search />
                    <input
                      ref={input}
                      aria-label="Search logins"
                      type="text"
                      placeholder="Search logins, sites, usernames"
                      value={query}
                      onChange={(e) => {
                        search(e.target.value)
                        show('')
                      }}
                    />
                    {query ? (
                      <IconButton label="Clear search" action={() => search('')}>
                        <X />
                      </IconButton>
                    ) : (
                      <kbd>Ctrl K</kbd>
                    )}
                  </div>
                  <div className="filters">
                    <select
                      aria-label="Filter by vault"
                      value={vault}
                      onChange={(e) => {
                        filter(e.target.value)
                        show('')
                      }}
                    >
                      <option value="">All vaults</option>
                      {vaults.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                    <button
                      className={'chip ' + (stars ? 'lit' : '')}
                      onClick={() => {
                        starred(!stars)
                        show('')
                      }}
                    >
                      <Star fill={stars ? 'currentColor' : 'none'} />
                      Favorites
                    </button>
                    <div className="grow" />
                    <IconButton label={az ? 'Sort by latest' : 'Sort A to Z'} action={() => sort(!az)}>
                      {az ? <ArrowDownAZ /> : <History />}
                    </IconButton>
                    <IconButton label="Organize vaults" action={manage}>
                      <Folders />
                    </IconButton>
                  </div>
                  {results.length ? (
                    <div className="panel loginList">{results.map((x) => row(x))}</div>
                  ) : (
                    <div className="empty">
                      {items.length ? (
                        <>
                          <SearchX />
                          <h2>No matching logins</h2>
                          <button className="textButton" onClick={clear}>
                            Clear filters
                          </button>
                        </>
                      ) : (
                        <>
                          <Safe />
                          <h2>Your vault is ready</h2>
                          <p>Save your first login to get started.</p>
                          <button
                            className="textButton"
                            onClick={() => modal({ type: 'settings', kind: 'restore' })}
                          >
                            Import an encrypted backup
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
              {active && detail(active)}
            </div>
          </>
        )}
        {page === 'Generator' && <Generator copy={(v) => void copy(v)} use={add} />}
        {page === 'Security' && (
          <div className="narrow">
            <div className="pageTitle">
              <h1>Password health</h1>
              <ShieldCheck className="accentText" />
            </div>
            <section className="panel health">
              <div
                className="ring"
                style={{
                  background:
                    'conic-gradient(var(--accentText) ' + (report.percent ?? 0) + '%, #352f4a 0)',
                }}
              >
                <strong>{report.percent === null ? '—' : report.percent + '%'}</strong>
              </div>
              <div>
                <h2>
                  {report.percent === null
                    ? 'No logins yet'
                    : report.flagged.size
                      ? 'Review your logins'
                      : 'All checks passed'}
                </h2>
                <p>
                  {items.length - report.flagged.size} of {items.length} pass local strength and reuse
                  checks.
                </p>
              </div>
            </section>
            <div className="stats">
              <div>
                <ShieldAlert />
                Weak <b>{report.weak.length}</b>
              </div>
              <div>
                <Copy />
                Reused <b>{report.reused.length}</b>
              </div>
            </div>
            {report.flagged.size > 0 && (
              <>
                <h3>Needs attention</h3>
                <section className="panel">
                  {items.filter((x) => report.flagged.has(x.id)).map((x) => row(x, true))}
                </section>
              </>
            )}
            <p className="hint">
              Strength is an estimate. Change passwords on the actual website before updating them here.
            </p>
            <button className="secondary wide" onClick={() => go('Generator')}>
              <WandSparkles />
              Generate password
            </button>
          </div>
        )}
        {page === 'Settings' && (
          <Settings
            data={data}
            save={(d) => write(d, 'Preferences saved')}
            vaults={manage}
            busy={busy}
            backup={() => protect(() => download(session.envelope))}
            open={(kind) => modal({ type: 'settings', kind })}
          />
        )}
      </main>
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
      {guarded ? (
        <Modal title="Verify PIN" close={close} busy={checking}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault()
              void verify()
            }}
          >
            <Fingerprint className="accentText" />
            <Secret
              autoFocus
              pin
              label="Password PIN"
              placeholder="Six digits"
              value={pin}
              onChange={inputPin}
            />
            <Notice message={error} />
            <button className="primary" disabled={checking}>
              Verify
            </button>
          </form>
        </Modal>
      ) : (
        dialog && (
          <Modal
            close={close}
            busy={busy || settingsBusy}
            title={
              dialog.type === 'editor'
                ? dialog.item.updated
                  ? 'Edit login'
                  : 'New login'
                : dialog.type === 'delete'
                  ? 'Delete login?'
                  : dialog.type === 'vaults'
                    ? 'Manage vaults'
                    : settingNames[dialog.kind]
            }
          >
            <Notice message={error} />
            {dialog.type === 'editor' && (
              <Editor item={dialog.item} vaults={vaults} save={upsert} busy={busy} />
            )}
            {dialog.type === 'delete' && (
              <div className="stack">
                <p>
                  Remove “{dialog.item.title}” from this device? This can only be undone with a backup.
                </p>
                <div className="actions">
                  <button className="secondary" onClick={close}>
                    Cancel
                  </button>
                  <button
                    disabled={busy}
                    className="danger"
                    onClick={() =>
                      write(
                        { ...data, items: items.filter((x) => x.id !== dialog.item.id) },
                        'Login deleted',
                        () => select(''),
                      )
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}
            {dialog.type === 'vaults' && (
              <VaultManager
                data={data}
                save={(next) => write(next, 'Vaults updated', clear)}
                busy={busy}
              />
            )}
            {dialog.type === 'settings' && (
              <SettingForm kind={dialog.kind} session={session} finish={save} onBusy={setSettingsBusy} />
            )}
          </Modal>
        )
      )}
    </div>
  )
}
