import {
  ChevronRight,
  Folders,
  FolderPlus,
  KeyRound,
  Plus,
  ShieldCheck,
  Shield,
  WandSparkles,
} from 'lucide-react'
import type { Data } from '../Services/model'

export function Overview({
  data,
  score,
  manage,
  credentials,
  security,
  add,
  generate,
}: {
  data: Data
  score: number | null
  manage: () => void
  credentials: () => void
  security: () => void
  add: () => void
  generate: () => void
}) {
  const actions = [
    { title: 'Create new vault', icon: FolderPlus, run: manage },
    { title: 'Add credential', icon: Plus, run: add },
    { title: 'Password generator', icon: WandSparkles, run: generate },
    { title: 'Security check', icon: ShieldCheck, run: security },
  ]
  return (
    <div className="overview">
      <div className="overviewTitle">
        <h1>Overview</h1>
        <p>Everything important, protected in one place.</p>
      </div>
      <div className="overviewGrid">
        <div className="statsGrid">
          <button className="panel summary" onClick={manage}>
            <span className="statIcon">
              <Folders />
            </span>
            <span>Total vaults</span>
            <strong>{data.vaults.length}</strong>
          </button>
          <button className="panel summary" onClick={credentials}>
            <span className="statIcon">
              <KeyRound />
            </span>
            <span>Total credentials</span>
            <strong>{data.items.length}</strong>
          </button>
          <button className="panel summary scoreRow" onClick={security}>
            <span className="statIcon">
              <Shield />
            </span>
            <span>Security score</span>
            <strong>{score === null ? '—' : score + '%'}</strong>
            <ChevronRight />
          </button>
        </div>
        <section className="panel quick">
          <h2>Quick actions</h2>
          {actions.map(({ title, icon: Icon, run }) => (
            <button key={title} onClick={run}>
              <Icon />
              <span>{title}</span>
              <ChevronRight />
            </button>
          ))}
        </section>
      </div>
    </div>
  )
}
