import { useState } from 'react'
import { Check, Sparkles, Pencil, Trash2, Plus, FolderClosed } from 'lucide-react'
import { generate, websiteURL, type Login, type Data, type Vault } from '../Services/model'
import { IconButton, Notice, Secret, Strength } from './Shared'

export function Editor({
  item,
  vaults,
  save,
  busy,
}: {
  item: Login
  vaults: Vault[]
  save: (v: Login) => void
  busy: boolean
}) {
  const [draft, set] = useState(item)
  const [error, fail] = useState('')
  function patch(fields: Partial<Login>) {
    set({ ...draft, ...fields })
    fail('')
  }
  return (
    <form
      className="stack"
      autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        if (!draft.title.trim()) return fail('Enter a name for this login.')
        const site = websiteURL(draft.website)
        if (draft.website.trim() && !site)
          return fail('Enter a valid website, such as https://example.com.')
        if (site && site.href.length > 2048) return fail('The website address is too long.')
        save({ ...draft, website: site?.href ?? '', updated: Date.now(), title: draft.title.trim() })
      }}
    >
      <div className="fields">
        <label>
          Login name
          <input
            autoFocus
            required
            placeholder="e.g. College portal"
            maxLength={150}
            value={draft.title}
            onChange={(e) => patch({ title: e.target.value })}
          />
        </label>
        <label>
          Vault
          <select value={draft.vaultId} onChange={(e) => patch({ vaultId: e.target.value })}>
            {vaults.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Website
        <input
          value={draft.website}
          maxLength={2048}
          placeholder="https://example.com"
          spellCheck={false}
          onChange={(e) => patch({ website: e.target.value })}
        />
      </label>
      <label>
        Username or email
        <input
          value={draft.username}
          maxLength={500}
          placeholder="name@example.com"
          spellCheck={false}
          onChange={(e) => patch({ username: e.target.value })}
        />
      </label>
      <div className="passwordField">
        <Secret
          label="Password"
          value={draft.password}
          limit={4096}
          onChange={(password) => patch({ password })}
        />
        <button
          className="textButton generate"
          type="button"
          onClick={() => patch({ password: generate() })}
        >
          <Sparkles />
          Generate
        </button>
        {draft.password && <Strength value={draft.password} />}
      </div>
      <label>
        Notes
        <textarea
          rows={2}
          value={draft.notes}
          maxLength={20000}
          placeholder="Optional"
          onChange={(e) => patch({ notes: e.target.value })}
        />
      </label>
      <Notice message={error} />
      <button className="primary" disabled={busy}>
        <Check />
        {busy ? 'Saving…' : 'Save login'}
      </button>
    </form>
  )
}

export function VaultManager({
  data,
  save,
  busy,
}: {
  data: Data
  save: (d: Data) => void
  busy: boolean
}) {
  const [draft, set] = useState<Vault>({ id: '', name: '' })
  const [deleting, remove] = useState<Vault | null>(null)
  const [error, fail] = useState('')
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        const name = draft.name.trim()
        if (!name) return fail('Enter a vault name.')
        if (data.vaults.some((v) => v.id !== draft.id && v.name.toLowerCase() === name.toLowerCase()))
          return fail('A vault with that name already exists.')
        const vaults = draft.id
          ? data.vaults.map((v) => (v.id === draft.id ? { ...v, name } : v))
          : [...data.vaults, { id: crypto.randomUUID(), name }]
        save({ ...data, vaults })
      }}
    >
      <div className="panel">
        {data.vaults.map((v) => {
          const total = data.items.filter((x) => x.vaultId === v.id).length
          return (
            <div className="vaultRow" key={v.id}>
              <FolderClosed />
              <span className="grow ellipsis">{v.name}</span>
              <small>{total}</small>
              <IconButton
                label={'Rename ' + v.name}
                action={() => {
                  set(v)
                  remove(null)
                  fail('')
                }}
              >
                <Pencil />
              </IconButton>
              <IconButton
                label={'Delete ' + v.name}
                disabled={!!total || data.vaults.length === 1}
                action={() => remove(v)}
              >
                <Trash2 />
              </IconButton>
            </div>
          )
        })}
      </div>
      <small>Move logins out of a vault before deleting it. Keep at least one vault.</small>
      {deleting ? (
        <>
          <p>Delete the empty vault “{deleting.name}”?</p>
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => save({ ...data, vaults: data.vaults.filter((v) => v.id !== deleting.id) })}
          >
            Confirm deletion
          </button>
        </>
      ) : (
        <>
          <label>
            {draft.id ? 'Rename vault' : 'New vault'}
            <input
              value={draft.name}
              maxLength={50}
              autoFocus
              placeholder="e.g. Work"
              required
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          <Notice message={error} />
          <button className="primary" disabled={busy}>
            {draft.id ? (
              <>
                <Check />
                Save name
              </>
            ) : (
              <>
                <Plus />
                Create vault
              </>
            )}
          </button>
        </>
      )}
    </form>
  )
}
