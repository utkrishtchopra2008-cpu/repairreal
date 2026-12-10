import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { CATEGORY_LABELS } from '@shared/catalog.ts'
import { Badge, ErrorBox, formatDate, Logo, Notice, Spinner } from '../components/ui'
import { acceptTransfer, transferSummary, type TransferSummary } from '../services/passportService'
import { useAuth } from '../state/AuthContext'
import { useProduct } from '../state/ProductContext'

/** Buyer view: shows only what the transfer_summary function returns. */
export default function TransferPage() {
  const { token } = useParams<{ token: string }>()
  const { user } = useAuth()
  const { selectProduct } = useProduct()
  const navigate = useNavigate()
  const [summary, setSummary] = useState<TransferSummary | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    setError(null)
    transferSummary(token!).then(setSummary).catch((e) => setError(e.message))
  }, [token])
  useEffect(load, [load])

  async function accept() {
    setBusy(true); setError(null)
    try {
      const id = await acceptTransfer(token!)
      const p = summary!.product!
      selectProduct({ passportId: id, brand: p.brand, model: p.model, variant: p.variant, variantUnknown: !p.variant, category: p.category })
      navigate(`/passport/${id}`)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const s = summary
  return (
    <div className="page" style={{ maxWidth: 760 }}>
      <div className="row" style={{ marginBottom: 18 }}><Logo /><strong>RepairPassport</strong><span className="muted small">· Ownership transfer</span></div>
      {!s && !error && <div className="row muted"><Spinner /> Checking transfer link…</div>}
      {error && <ErrorBox message={error} onRetry={load} />}
      {s && s.status !== 'pending' && (
        <Notice tone="warn" title={{ not_found: 'Transfer link not recognised', expired: 'This transfer link has expired', revoked: 'This transfer was cancelled by the owner', accepted: 'This transfer has already been accepted' }[s.status] ?? 'Unavailable'}>
          Ask the current owner for a new link if you are expecting this product.
        </Notice>
      )}
      {s && s.status === 'pending' && s.product && (
        <div className="stack-lg">
          <div className="passport-head">
            <span className="eyebrow">You have been offered this product passport</span>
            <h1>{s.product.brand} {s.product.model}</h1>
            <span className="muted small">{CATEGORY_LABELS[s.product.category]} · Variant {s.product.variant ?? 'unknown'}</span>
          </div>
          <div className="card stack">
            <dl className="kv">
              <dt>Purchase year</dt><dd>{s.product.purchase_year ?? 'Not recorded'}</dd>
              <dt>Warranty until</dt><dd>{formatDate(s.product.warranty_until)}</dd>
              <dt>Addressed to</dt><dd className="mono">{s.recipient_hint}</dd>
              <dt>Link expires</dt><dd>{new Date(s.expires_at!).toLocaleString()}</dd>
              <dt>Documents on file</dt><dd>{Object.entries(s.document_counts ?? {}).map(([k, n]) => `${n} ${k.replace('_', ' ')}`).join(', ') || 'None'}</dd>
            </dl>
          </div>
          <div className="card stack">
            <div className="row-between"><h2>Completed repairs</h2><Badge tone="neutral" plain>Owner-reported, not verified</Badge></div>
            {(s.completed_repairs ?? []).length === 0 && <p className="small muted">No completed repairs recorded.</p>}
            <ul className="timeline">
              {(s.completed_repairs ?? []).map((r, i) => (
                <li key={i}><span className="date">{formatDate(r.service_date)}</span>
                  <div className="card flat"><strong>{r.repair_performed}</strong><br /><span className="small muted">{r.components_replaced.length ? `Replaced: ${r.components_replaced.join(', ')}` : 'No parts replaced'}</span></div>
                </li>
              ))}
            </ul>
          </div>
          <Notice>This summary deliberately excludes the current owner's documents, costs, assessment notes and personal details. After you accept, the passport's documents and repair history move to your account.</Notice>
          {user ? (
            <div className="row">
              <button className="btn signal" onClick={accept} disabled={busy}>{busy ? <Spinner label="Accepting" /> : null} Accept transfer as {user.email}</button>
              <span className="small muted">Only the account the link was addressed to can accept.</span>
            </div>
          ) : (
            <div className="row">
              <Link className="btn signal" to={`/login?next=${encodeURIComponent(`/transfer/${token}`)}`}>Sign in to accept</Link>
              <Link className="btn secondary" to={`/signup?next=${encodeURIComponent(`/transfer/${token}`)}`}>Create an account</Link>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
