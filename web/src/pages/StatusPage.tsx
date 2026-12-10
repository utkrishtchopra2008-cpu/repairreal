import { useState } from 'react'
import { Badge, Spinner } from '../components/ui'
import { backendConfigured, invokeFunction, isFunctionError, requireSupabase } from '../lib/supabase'
import { catalogSource, supportedModels } from '../services/catalogService'

type Check = { name: string; status: 'ok' | 'unconfigured' | 'error' | 'pending'; detail: string }

/** Integration status for judges and maintainers. Probes only; never shows secrets. */
export default function StatusPage() {
  const [checks, setChecks] = useState<Check[] | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    setBusy(true)
    const out: Check[] = []
    out.push({ name: 'Supabase (auth, database, storage)', status: backendConfigured ? 'ok' : 'unconfigured', detail: backendConfigured ? 'Public URL and publishable key are set.' : 'VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY missing.' })
    if (backendConfigured) {
      const { error } = await requireSupabase().from('products').select('id', { head: true, count: 'exact' })
      out.push({ name: 'Database schema', status: error ? 'error' : 'ok', detail: error ? error.message : 'products table reachable with RLS.' })
      // A deliberately empty request: validation errors prove the function is deployed and reachable.
      try { await invokeFunction('assess', { stage: 'questions' }); out.push({ name: 'AI assessment (assess)', status: 'ok', detail: 'Reachable.' }) } catch (e) {
        const fe = isFunctionError(e) ? e : null
        out.push({
          name: 'AI assessment (assess)',
          status: fe?.code === 'ai_unconfigured' ? 'unconfigured' : fe?.code === 'missing_product' ? 'ok' : 'error',
          detail: fe?.code === 'missing_product' ? 'Deployed, and ANTHROPIC_API_KEY is set.' : fe?.message ?? String(e),
        })
      }
      try { await invokeFunction('repair-shops', { action: 'search' }); out.push({ name: 'Repair-shop discovery (repair-shops)', status: 'ok', detail: 'Reachable.' }) } catch (e) {
        const fe = isFunctionError(e) ? e : null
        out.push({ name: 'Repair-shop discovery (repair-shops)', status: fe?.code === 'missing_location' ? 'ok' : 'error', detail: fe?.code === 'missing_location' ? 'Deployed. TinyFish status is shown with each search.' : fe?.message ?? String(e) })
      }
    }
    out.push({ name: 'Component catalog', status: 'ok', detail: `${catalogSource.label}: ${supportedModels().map((m) => `${m.brand} ${m.model}`).join(', ')}` })
    out.push({ name: 'Demo fixtures', status: 'ok', detail: 'Three washing-machine scenarios. Always labelled "Demo fixture, not AI"; only used when you choose them.' })
    setChecks(out)
    setBusy(false)
  }

  return (
    <div className="stack-lg" style={{ maxWidth: 860 }}>
      <div className="page-head"><div><span className="eyebrow">Integration status</span><h1>What's live and what's demo</h1><p>Probes each integration from your browser session. Secrets are never displayed.</p></div>
        <button className="btn" onClick={run} disabled={busy}>{busy ? <Spinner /> : null} Run checks</button></div>
      {checks?.map((c) => (
        <div key={c.name} className="card row-between">
          <div className="stack" style={{ gap: 2 }}><strong>{c.name}</strong><span className="small muted">{c.detail}</span></div>
          <Badge tone={c.status === 'ok' ? 'live' : c.status === 'unconfigured' ? 'warn' : 'danger'}>{c.status}</Badge>
        </div>
      ))}
    </div>
  )
}
