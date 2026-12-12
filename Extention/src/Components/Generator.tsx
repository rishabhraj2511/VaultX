import { useState } from 'react'
import { Copy, Plus, RefreshCw, Sparkles } from 'lucide-react'
import { defaults, generate, type Choices } from '../Services/model'
import { Strength, Toggle, IconButton } from './Shared'

export function Generator({
  copy,
  use,
}: {
  copy: (value: string) => void
  use: (value: string) => void
}) {
  const [options, change] = useState(defaults)
  const [length, setLength] = useState(20)
  const [value, setValue] = useState(() => generate())
  function update(len: number, choices: Choices) {
    setLength(len)
    change(choices)
    setValue(generate(len, choices))
  }
  return (
    <div className="narrow generatorPage">
      <div className="pageTitle">
        <h1>Generator</h1>
        <Sparkles className="accentText" />
      </div>
      <section className="generated">
        <div className="between">
          <small>Generated password</small>
          <IconButton label="Regenerate password" action={() => update(length, options)}>
            <RefreshCw />
          </IconButton>
        </div>
        <div className="passwordText">
          {Array.from(value, (ch, i) => (
            <span className={/\d/.test(ch) ? 'digit' : /[^a-zA-Z]/.test(ch) ? 'symbol' : ''} key={i}>
              {ch}
            </span>
          ))}
        </div>
        <Strength value={value} />
      </section>
      <section className="panel options">
        <label>
          <span className="between">
            Length <b className="number">{length}</b>
          </span>
          <input
            type="range"
            min="12"
            max="64"
            value={length}
            onChange={(e) => update(+e.target.value, options)}
          />
        </label>
        {(Object.keys(options) as (keyof Choices)[]).map((k) => (
          <div key={k} className="between">
            <span>{k}</span>
            <Toggle
              label={k}
              checked={options[k]}
              disabled={options[k] && Object.values(options).filter(Boolean).length === 1}
              onChange={(checked) => update(length, { ...options, [k]: checked })}
            />
          </div>
        ))}
      </section>
      <div className="actions">
        <button className="secondary" onClick={() => copy(value)}>
          <Copy />
          Copy
        </button>
        <button className="primary" onClick={() => use(value)}>
          <Plus />
          Use in new login
        </button>
      </div>
    </div>
  )
}
