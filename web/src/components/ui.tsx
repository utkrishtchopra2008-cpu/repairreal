import type { ReactNode } from 'react'

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return <span className="spinner" role="status" aria-label={label} />
}

export function Badge({ tone = 'neutral', children, plain }: { tone?: 'live' | 'demo' | 'warn' | 'neutral' | 'danger'; children: ReactNode; plain?: boolean }) {
  return <span className={`badge ${tone} ${plain ? 'plain' : ''}`}>{children}</span>
}

export function Notice({ tone = 'neutral', title, children, action }: { tone?: 'demo' | 'warn' | 'danger' | 'live' | 'neutral'; title?: string; children?: ReactNode; action?: ReactNode }) {
  const icon = { demo: 'DEMO', warn: '!', danger: '!', live: '●', neutral: 'i' }[tone]
  return (
    <div className={`notice ${tone}`} role={tone === 'danger' ? 'alert' : 'note'}>
      <span className="icon" aria-hidden="true">{icon}</span>
      <div className="stack" style={{ gap: 4, flex: 1 }}>
        {title && <strong>{title}</strong>}
        {children && <div className="small">{children}</div>}
        {action && <div style={{ marginTop: 6 }}>{action}</div>}
      </div>
    </div>
  )
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action && <div style={{ marginTop: 14 }}>{action}</div>}
    </div>
  )
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <Notice tone="danger" title="Something went wrong" action={onRetry && <button className="btn secondary small" onClick={onRetry}>Retry</button>}>
      {message}
    </Notice>
  )
}

export function ModeBadge({ mode, model }: { mode: 'live' | 'demo'; model?: string | null }) {
  return mode === 'live'
    ? <Badge tone="live">Live AI{model ? ` · ${model}` : ''}</Badge>
    : <Badge tone="demo">Demo fixture, not AI</Badge>
}

export function Logo() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="8" fill="#13203a" />
      <circle cx="16" cy="16" r="9" fill="none" stroke="#f2efe7" strokeWidth="2.4" />
      <circle cx="16" cy="16" r="3.2" fill="#ff6a3d" />
    </svg>
  )
}

export function download(filename: string, text: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function formatDate(d: string | null | undefined) {
  if (!d) return '—'
  const date = new Date(d.length === 10 ? d + 'T00:00:00' : d)
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export function money(n: number | null | undefined, currency = 'GBP') {
  if (n === null || n === undefined) return '—'
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(n)
  } catch {
    return `${currency} ${n.toFixed(2)}`
  }
}
