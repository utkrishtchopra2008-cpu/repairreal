import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { CATEGORY_LABELS, type ProductCategory } from '@shared/catalog.ts'
import { Badge, Empty, ErrorBox, formatDate, money, Notice, Spinner } from '../components/ui'
import { useProduct } from '../state/ProductContext'
import { catalogById, matchProduct } from '../services/catalogService'
import {
  createQuote, createServiceRecord, createTransfer, deleteDocument, deleteProduct, deleteQuote, deleteServiceRecord,
  documentUrl, getProduct, listDocuments, listQuotes, listServiceRecords, listTransfers, revokeTransfer, updateProduct,
  uploadDocument, validateUpload, type DocumentKind, type Product, type ProductDocument, type RepairQuote, type ServiceRecord, type Transfer,
} from '../services/passportService'

type Tab = 'overview' | 'documents' | 'history' | 'quotes' | 'transfer'
const TABS: [Tab, string][] = [['overview', 'Overview'], ['documents', 'Documents'], ['history', 'Service history'], ['quotes', 'Quote comparison'], ['transfer', 'Transfer ownership']]

export default function PassportDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [product, setProduct] = useState<Product | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('overview')
  const { product: selected, selectProduct } = useProduct()

  const load = useCallback(() => {
    setError(null)
    getProduct(id!).then(setProduct).catch((e) => setError(e.message))
  }, [id])
  useEffect(load, [load])

  if (error) return <ErrorBox message={error} onRetry={load} />
  if (product === undefined) return <div className="row muted"><Spinner /> Loading passport…</div>
  if (product === null) return <Empty title="Passport not found" action={<Link className="btn" to="/passport">Back to passports</Link>}>It may have been transferred or deleted, or it belongs to another account.</Empty>

  const isSelected = selected?.passportId === product.id
  const select = () => selectProduct({ passportId: product.id, brand: product.brand, model: product.model, variant: product.variant, variantUnknown: product.variant_unknown, category: product.category })

  return (
    <div className="stack-lg">
      <div className="passport-head">
        <div className="row-between">
          <div className="stack" style={{ gap: 6 }}>
            <span className="eyebrow">Product passport · {CATEGORY_LABELS[product.category]}</span>
            <h1>{product.brand} {product.model}</h1>
            <span className="muted mono small">Variant: {product.variant ?? 'unknown'} · Serial: {product.serial_number ?? 'not recorded'} · ID {product.id.slice(0, 8)}</span>
          </div>
          <div className="row">
            {isSelected ? <Badge tone="live">Selected product</Badge> : <button className="btn signal" onClick={select}>Use this product</button>}
            {catalogById(product.catalog_id) && <Link className="btn secondary" to="/explore" onClick={() => { if (!isSelected) select() }}>Explore components</Link>}
          </div>
        </div>
      </div>
      <div className="passport-tabs" role="tablist" aria-label="Passport sections">
        {TABS.map(([k, label]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>
      {tab === 'overview' && <Overview product={product} onSaved={setProduct} />}
      {tab === 'documents' && <Documents productId={product.id} />}
      {tab === 'history' && <History productId={product.id} />}
      {tab === 'quotes' && <Quotes productId={product.id} />}
      {tab === 'transfer' && <TransferTab product={product} />}
    </div>
  )
}

// ------------------------------------------------------------------ overview
function Overview({ product, onSaved }: { product: Product; onSaved: (p: Product) => void }) {
  const navigate = useNavigate()
  const { product: selected, clearProduct, selectProduct } = useProduct()
  const [f, setF] = useState({ ...product })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!f.brand.trim() || !f.model.trim()) { setErr('Brand and model are required.'); return }
    setBusy(true); setErr(null); setMsg(null)
    try {
      const m = matchProduct(f.brand, f.model)
      const updated = await updateProduct(product.id, {
        brand: f.brand.trim(), model: f.model.trim(), variant: f.variant_unknown ? null : (f.variant?.trim() || null), variant_unknown: f.variant_unknown,
        category: f.category, catalog_id: m && m.category === f.category ? m.id : null,
        serial_number: f.serial_number?.trim() || null, purchase_date: f.purchase_date || null, retailer: f.retailer?.trim() || null,
        warranty_until: f.warranty_until || null, notes: f.notes?.trim() || null,
      })
      onSaved(updated)
      if (selected?.passportId === product.id) selectProduct({ passportId: updated.id, brand: updated.brand, model: updated.model, variant: updated.variant, variantUnknown: updated.variant_unknown, category: updated.category })
      setMsg('Saved.')
    } catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }

  async function remove() {
    setBusy(true)
    try {
      await deleteProduct(product.id)
      if (selected?.passportId === product.id) clearProduct()
      navigate('/passport')
    } catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  const set = (k: keyof Product) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  return (
    <form className="card stack" onSubmit={save}>
      <h2>Product details</h2>
      <div className="grid-3">
        <label className="field"><span>Brand</span><input className="input" value={f.brand} onChange={set('brand')} maxLength={80} required /></label>
        <label className="field"><span>Model</span><input className="input mono" value={f.model} onChange={set('model')} maxLength={80} required /></label>
        <label className="field"><span>Category</span>
          <select className="select" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as ProductCategory })}>
            {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
        </label>
        <label className="field"><span>Variant</span><input className="input mono" value={f.variant ?? ''} onChange={set('variant')} disabled={f.variant_unknown} maxLength={80} /></label>
        <label className="field"><span>Serial number</span><input className="input mono" value={f.serial_number ?? ''} onChange={set('serial_number')} maxLength={80} /></label>
        <label className="field"><span>Retailer</span><input className="input" value={f.retailer ?? ''} onChange={set('retailer')} maxLength={120} /></label>
        <label className="field"><span>Purchase date</span><input className="input" type="date" value={f.purchase_date ?? ''} onChange={set('purchase_date')} /></label>
        <label className="field"><span>Warranty until</span><input className="input" type="date" value={f.warranty_until ?? ''} onChange={set('warranty_until')} /></label>
      </div>
      <label className="check"><input type="checkbox" checked={f.variant_unknown} onChange={(e) => setF({ ...f, variant_unknown: e.target.checked })} /> <span>Variant unknown</span></label>
      <label className="field"><span>Notes</span><textarea className="textarea" value={f.notes ?? ''} onChange={set('notes')} maxLength={2000} /></label>
      {err && <ErrorBox message={err} />}
      {msg && <p className="small" role="status">{msg}</p>}
      <div className="row-between">
        <button className="btn" disabled={busy}>{busy ? <Spinner label="Saving" /> : null} Save details</button>
        {!confirmDelete
          ? <button type="button" className="btn danger" onClick={() => setConfirmDelete(true)}>Delete passport</button>
          : <div className="row"><span className="small">Delete this passport, its documents and history permanently?</span>
              <button type="button" className="btn danger" onClick={remove} disabled={busy}>Yes, delete permanently</button>
              <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>Cancel</button></div>}
      </div>
    </form>
  )
}

// ---------------------------------------------------------------- documents
const KIND_LABEL: Record<DocumentKind, string> = { invoice: 'Invoice', photo: 'Product photo', warranty: 'Warranty', manual: 'Manual', repair_receipt: 'Repair receipt', other: 'Other' }

function Documents({ productId }: { productId: string }) {
  const [docs, setDocs] = useState<ProductDocument[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [kind, setKind] = useState<DocumentKind>('invoice')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => { setErr(null); listDocuments(productId).then(setDocs).catch((e) => setErr(e.message)) }, [productId])
  useEffect(load, [load])

  async function upload(e: FormEvent) {
    e.preventDefault()
    if (!file) { setErr('Choose a file to upload.'); return }
    setBusy(true); setErr(null)
    try {
      await uploadDocument(productId, file, kind, title)
      setFile(null); setTitle('')
      ;(e.target as HTMLFormElement).reset()
      load()
    } catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }

  async function open(d: ProductDocument) {
    try { window.open(await documentUrl(d), '_blank', 'noopener') } catch (e) { setErr((e as Error).message) }
  }

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <form className="card stack" onSubmit={upload}>
        <h2>Upload a document</h2>
        <p className="small muted">Private to your account. Files are served only through short-lived signed links. PDF or images, up to 10 MB.</p>
        <label className="field"><span>File</span>
          <input className="input" type="file" accept="application/pdf,image/jpeg,image/png,image/webp,image/heic"
            onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); setErr(f ? validateUpload(f) : null) }} />
        </label>
        <div className="grid-2">
          <label className="field"><span>Type</span>
            <select className="select" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
              {(Object.keys(KIND_LABEL) as DocumentKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          <label className="field"><span>Title</span><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" maxLength={160} /></label>
        </div>
        {err && <ErrorBox message={err} />}
        <button className="btn" disabled={busy || !file}>{busy ? <Spinner label="Uploading" /> : null} Upload</button>
      </form>
      <section className="card stack">
        <h2>Documents</h2>
        {!docs && !err && <div className="row muted"><Spinner /> Loading…</div>}
        {docs && docs.length === 0 && <p className="muted small">No documents yet. Invoices, warranty cards and manuals help with repairs and resale.</p>}
        {docs && docs.map((d) => (
          <div key={d.id} className="row-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
            <div className="stack" style={{ gap: 2 }}>
              <strong>{d.title}</strong>
              <span className="small muted">{KIND_LABEL[d.kind]} · {(d.size_bytes / 1024).toFixed(0)} KB · {formatDate(d.created_at)}</span>
            </div>
            <div className="row">
              <button className="btn secondary small" onClick={() => open(d)}>Open</button>
              <button className="btn danger small" onClick={async () => { if (window.confirm(`Delete "${d.title}" permanently?`)) { try { await deleteDocument(d); load() } catch (e) { setErr((e as Error).message) } } }}>Delete</button>
            </div>
          </div>
        ))}
      </section>
    </div>
  )
}

// ------------------------------------------------------------------ history
function History({ productId }: { productId: string }) {
  const [records, setRecords] = useState<ServiceRecord[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState<File | null>(null)
  const today = new Date().toLocaleDateString('en-CA')
  const empty = { record_type: 'completed_repair' as ServiceRecord['record_type'], service_date: today, reported_problem: '', repair_performed: '', components: '', cost: '', currency: 'GBP', provider_name: '' }
  const [f, setF] = useState(empty)
  const load = useCallback(() => { setErr(null); listServiceRecords(productId).then(setRecords).catch((e) => setErr(e.message)) }, [productId])
  useEffect(load, [load])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!f.reported_problem.trim()) { setErr('Describe the reported problem.'); return }
    if (f.record_type === 'completed_repair' && !f.repair_performed.trim()) { setErr('Describe the repair performed.'); return }
    if (f.cost && (isNaN(Number(f.cost)) || Number(f.cost) < 0)) { setErr('Cost must be a positive number.'); return }
    if (receipt) { const p = validateUpload(receipt); if (p) { setErr(p); return } }
    setBusy(true); setErr(null)
    try {
      const rec = await createServiceRecord({
        product_id: productId, record_type: f.record_type, service_date: f.service_date, reported_problem: f.reported_problem.trim(),
        repair_performed: f.record_type === 'completed_repair' ? f.repair_performed.trim() : null,
        components_replaced: f.record_type === 'completed_repair' ? f.components.split(',').map((s) => s.trim()).filter(Boolean) : [],
        cost: f.cost ? Number(f.cost) : null, currency: f.currency.toUpperCase().slice(0, 3), provider_name: f.provider_name.trim() || null,
      })
      if (receipt) await uploadDocument(productId, receipt, 'repair_receipt', `Receipt: ${rec.service_date}`, rec.id)
      setF(empty); setReceipt(null)
      ;(e.target as HTMLFormElement).reset()
      load()
    } catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }

  const completed = records?.filter((r) => r.record_type === 'completed_repair') ?? []
  const suspected = records?.filter((r) => r.record_type === 'suspected_fault') ?? []
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <form className="card stack" onSubmit={submit}>
        <h2>Add to history</h2>
        <div className="chips" role="radiogroup" aria-label="Record type">
          <button type="button" className="chip" aria-pressed={f.record_type === 'completed_repair'} onClick={() => setF({ ...f, record_type: 'completed_repair' })}>Completed repair</button>
          <button type="button" className="chip" aria-pressed={f.record_type === 'suspected_fault'} onClick={() => setF({ ...f, record_type: 'suspected_fault' })}>Suspected fault</button>
        </div>
        <div className="grid-2">
          <label className="field"><span>Date</span><input className="input" type="date" value={f.service_date} max={today} onChange={(e) => setF({ ...f, service_date: e.target.value })} required /></label>
          <label className="field"><span>Repair provider</span><input className="input" value={f.provider_name} onChange={(e) => setF({ ...f, provider_name: e.target.value })} maxLength={160} placeholder="Optional" /></label>
        </div>
        <label className="field"><span>Reported problem</span><textarea className="textarea" style={{ minHeight: 70 }} value={f.reported_problem} onChange={(e) => setF({ ...f, reported_problem: e.target.value })} maxLength={2000} /></label>
        {f.record_type === 'completed_repair' && (
          <>
            <label className="field"><span>Repair performed</span><textarea className="textarea" style={{ minHeight: 70 }} value={f.repair_performed} onChange={(e) => setF({ ...f, repair_performed: e.target.value })} maxLength={2000} /></label>
            <label className="field"><span>Components replaced <span className="hint">(comma-separated)</span></span><input className="input" value={f.components} onChange={(e) => setF({ ...f, components: e.target.value })} placeholder="e.g. Drain pump" /></label>
            <div className="grid-2">
              <label className="field"><span>Cost</span><input className="input" inputMode="decimal" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder="0.00" /></label>
              <label className="field"><span>Currency</span><input className="input mono" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} maxLength={3} /></label>
            </div>
            <label className="field"><span>Supporting document <span className="hint">(optional receipt or report)</span></span>
              <input className="input" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
            </label>
          </>
        )}
        <p className="small muted">Records are owner-reported. RepairPassport does not verify them with the technician.</p>
        {err && <ErrorBox message={err} />}
        <button className="btn" disabled={busy}>{busy ? <Spinner label="Saving" /> : null} Save record</button>
      </form>
      <div className="stack">
        <section className="card stack">
          <div className="row-between"><h2>Completed repairs</h2><Badge tone="neutral" plain>Owner-reported</Badge></div>
          {!records && !err && <div className="row muted"><Spinner /> Loading…</div>}
          {records && completed.length === 0 && <p className="small muted">No completed repairs recorded.</p>}
          <ul className="timeline">
            {completed.map((r) => (
              <li key={r.id}>
                <span className="date">{formatDate(r.service_date)}</span>
                <div className="card flat stack" style={{ gap: 6 }}>
                  <strong>{r.repair_performed}</strong>
                  <span className="small muted">Problem: {r.reported_problem}</span>
                  <span className="small">{r.components_replaced.length ? `Replaced: ${r.components_replaced.join(', ')}` : 'No parts replaced'} · {money(r.cost, r.currency)}{r.provider_name ? ` · ${r.provider_name}` : ''}</span>
                  <button className="btn ghost small" style={{ width: 'fit-content' }} onClick={async () => { if (window.confirm('Delete this record?')) { await deleteServiceRecord(r.id).catch((e) => setErr(e.message)); load() } }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
        <section className="card stack">
          <div className="row-between"><h2>Suspected faults</h2><Badge tone="warn" plain>Unconfirmed</Badge></div>
          {records && suspected.length === 0 && <p className="small muted">None. Assessments you save appear here, separate from completed repairs.</p>}
          <ul className="timeline">
            {suspected.map((r) => (
              <li key={r.id}>
                <span className="date">{formatDate(r.service_date)}</span>
                <div className="card flat stack" style={{ gap: 6 }}>
                  <span style={{ whiteSpace: 'pre-wrap' }}>{r.reported_problem}</span>
                  <button className="btn ghost small" style={{ width: 'fit-content' }} onClick={async () => { if (window.confirm('Delete this record?')) { await deleteServiceRecord(r.id).catch((e) => setErr(e.message)); load() } }}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------- quotes
function Quotes({ productId }: { productId: string }) {
  const [quotes, setQuotes] = useState<RepairQuote[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const blank = { provider_name: '', quote_date: new Date().toLocaleDateString('en-CA'), currency: 'GBP', labour: '', parts: '', taxes: '', other_charges: '', parts_replaced: '', description: '', repair_warranty: '' }
  const [f, setF] = useState(blank)
  const load = useCallback(() => { setErr(null); listQuotes(productId).then(setQuotes).catch((e) => setErr(e.message)) }, [productId])
  useEffect(load, [load])

  async function submit(e: FormEvent) {
    e.preventDefault()
    const nums = ['labour', 'parts', 'taxes', 'other_charges'] as const
    if (!f.provider_name.trim()) { setErr('Enter the repair provider.'); return }
    for (const k of nums) if (f[k] && (isNaN(Number(f[k])) || Number(f[k]) < 0)) { setErr('Amounts must be positive numbers.'); return }
    setBusy(true); setErr(null)
    try {
      await createQuote({
        product_id: productId, provider_name: f.provider_name.trim(), quote_date: f.quote_date, currency: f.currency.toUpperCase().slice(0, 3),
        labour: Number(f.labour || 0), parts: Number(f.parts || 0), taxes: Number(f.taxes || 0), other_charges: Number(f.other_charges || 0),
        parts_replaced: f.parts_replaced.split(',').map((s) => s.trim()).filter(Boolean), description: f.description.trim() || null, repair_warranty: f.repair_warranty.trim() || null,
      })
      setF(blank); load()
    } catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }

  const minTotal = quotes && quotes.length ? Math.min(...quotes.map((q) => Number(q.total))) : null
  const rows: [string, (q: RepairQuote) => ReactNode, boolean?][] = [
    ['Quote date', (q) => formatDate(q.quote_date)],
    ['Labour', (q) => money(Number(q.labour), q.currency), true],
    ['Parts', (q) => money(Number(q.parts), q.currency), true],
    ['Taxes', (q) => money(Number(q.taxes), q.currency), true],
    ['Other charges', (q) => money(Number(q.other_charges), q.currency), true],
    ['Parts to be replaced', (q) => q.parts_replaced.join(', ') || '—'],
    ['Repair description', (q) => q.description ?? '—'],
    ['Warranty on repair', (q) => q.repair_warranty ?? 'Not stated'],
  ]
  return (
    <div className="stack-lg">
      {quotes && quotes.length > 0 ? (
        <div className="table-wrap">
          <table className="compare">
            <thead><tr><th scope="col">Compare</th>{quotes.map((q) => <th key={q.id} scope="col">{q.provider_name}</th>)}</tr></thead>
            <tbody>
              {rows.map(([label, fn, num]) => (
                <tr key={label}><th scope="row">{label}</th>{quotes.map((q) => <td key={q.id} className={num ? 'num' : ''}>{fn(q)}</td>)}</tr>
              ))}
              <tr className="total"><th scope="row">Total</th>{quotes.map((q) => (
                <td key={q.id} className="num">{money(Number(q.total), q.currency)} {Number(q.total) === minTotal && quotes.length > 1 && <span className="best">· lowest</span>}</td>
              ))}</tr>
              <tr><th scope="row"></th>{quotes.map((q) => <td key={q.id}><button className="btn ghost small" onClick={async () => { if (window.confirm('Delete this quote?')) { await deleteQuote(q.id).catch((e) => setErr(e.message)); load() } }}>Delete</button></td>)}</tr>
            </tbody>
          </table>
        </div>
      ) : quotes ? <Empty title="No quotes yet">Add the quotes you receive to compare them side by side. Lowest total is not always best; check warranty and parts.</Empty> : !err && <div className="row muted"><Spinner /> Loading…</div>}
      {quotes && new Set(quotes.map((q) => q.currency)).size > 1 && <Notice tone="warn">These quotes use different currencies, so totals are not directly comparable.</Notice>}
      <form className="card stack" onSubmit={submit}>
        <h2>Add a quote</h2>
        <div className="grid-3">
          <label className="field"><span>Repair provider</span><input className="input" value={f.provider_name} onChange={(e) => setF({ ...f, provider_name: e.target.value })} maxLength={160} /></label>
          <label className="field"><span>Quote date</span><input className="input" type="date" value={f.quote_date} onChange={(e) => setF({ ...f, quote_date: e.target.value })} /></label>
          <label className="field"><span>Currency</span><input className="input mono" value={f.currency} onChange={(e) => setF({ ...f, currency: e.target.value })} maxLength={3} /></label>
          {(['labour', 'parts', 'taxes', 'other_charges'] as const).map((k) => (
            <label key={k} className="field"><span>{{ labour: 'Labour', parts: 'Parts cost', taxes: 'Taxes', other_charges: 'Other charges' }[k]}</span>
              <input className="input" inputMode="decimal" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} placeholder="0.00" /></label>
          ))}
          <label className="field"><span>Warranty on repair</span><input className="input" value={f.repair_warranty} onChange={(e) => setF({ ...f, repair_warranty: e.target.value })} placeholder="e.g. 90 days parts and labour" maxLength={160} /></label>
        </div>
        <label className="field"><span>Parts to be replaced <span className="hint">(comma-separated)</span></span><input className="input" value={f.parts_replaced} onChange={(e) => setF({ ...f, parts_replaced: e.target.value })} /></label>
        <label className="field"><span>Repair description</span><textarea className="textarea" style={{ minHeight: 70 }} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={2000} /></label>
        {err && <ErrorBox message={err} />}
        <button className="btn" disabled={busy}>{busy ? <Spinner label="Saving" /> : null} Add quote</button>
      </form>
    </div>
  )
}

// ----------------------------------------------------------------- transfer
function TransferTab({ product }: { product: Product }) {
  const [transfers, setTransfers] = useState<Transfer[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [email, setEmail] = useState('')
  const [hours, setHours] = useState(72)
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState<{ url: string; qr: string; expires: string } | null>(null)
  const load = useCallback(() => { setErr(null); listTransfers(product.id).then(setTransfers).catch((e) => setErr(e.message)) }, [product.id])
  useEffect(load, [load])

  async function create(e: FormEvent) {
    e.preventDefault()
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setErr('Enter the buyer\'s email address.'); return }
    setBusy(true); setErr(null)
    try {
      const t = await createTransfer(product.id, email.trim(), hours)
      const url = `${window.location.origin}/transfer/${t.token}`
      setCreated({ url, qr: await QRCode.toDataURL(url, { margin: 1, width: 400, color: { dark: '#13203a', light: '#ffffff' } }), expires: t.expires_at })
      setEmail(''); load()
    } catch (e2) { setErr((e2 as Error).message) } finally { setBusy(false) }
  }

  const statusOf = (t: Transfer) => t.status === 'pending' && new Date(t.expires_at) <= new Date() ? 'expired' : t.status
  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <div className="stack">
        <form className="card stack" onSubmit={create}>
          <h2>Transfer this passport</h2>
          <p className="small muted">Create a private link for one buyer. Only the person signed in with that email can accept it. Before accepting they see a restricted summary: product identity, purchase year, warranty date, completed repairs and document counts. They never see your documents, costs, assessment notes or personal details.</p>
          <Notice>When the buyer accepts, the passport moves to their account with its documents and repair history. Your assessment notes stay private to you.</Notice>
          <div className="grid-2">
            <label className="field"><span>Buyer's email</span><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" maxLength={200} /></label>
            <label className="field"><span>Link expires after</span>
              <select className="select" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                <option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option><option value={720}>30 days</option>
              </select>
            </label>
          </div>
          {err && <ErrorBox message={err} />}
          <button className="btn signal" disabled={busy}>{busy ? <Spinner label="Creating" /> : null} Create transfer link</button>
        </form>
        {created && (
          <section className="card stack fade-in" aria-labelledby="tl-h">
            <h3 id="tl-h">Transfer link created</h3>
            <Notice tone="warn">Copy the link or QR code now. For security only a fingerprint of it is stored, so it can't be shown again. Revoke it below and create a new one if it is lost.</Notice>
            <div className="qr"><img src={created.qr} alt="QR code for the transfer link" /></div>
            <input className="input mono small" readOnly value={created.url} onFocus={(e) => e.target.select()} aria-label="Transfer link" />
            <div className="row">
              <button className="btn" onClick={() => navigator.clipboard.writeText(created.url)}>Copy link</button>
              <a className="btn secondary" href={created.qr} download={`transfer-${product.model}.png`}>Download QR</a>
            </div>
            <p className="small muted">Expires {new Date(created.expires).toLocaleString()}.</p>
          </section>
        )}
      </div>
      <section className="card stack">
        <h2>Transfer links</h2>
        {!transfers && !err && <div className="row muted"><Spinner /> Loading…</div>}
        {transfers && transfers.length === 0 && <p className="small muted">No transfers yet.</p>}
        {transfers && transfers.map((t) => {
          const s = statusOf(t)
          return (
            <div key={t.id} className="row-between" style={{ borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              <div className="stack" style={{ gap: 2 }}>
                <strong>{t.recipient_email}</strong>
                <span className="small muted">Created {formatDate(t.created_at)} · {s === 'pending' ? `expires ${new Date(t.expires_at).toLocaleString()}` : s === 'accepted' ? `accepted ${formatDate(t.accepted_at)}` : s}</span>
              </div>
              <div className="row">
                <Badge tone={s === 'pending' ? 'warn' : s === 'accepted' ? 'live' : 'neutral'}>{s}</Badge>
                {s === 'pending' && <button className="btn danger small" onClick={async () => { try { await revokeTransfer(t.id); load() } catch (e) { setErr((e as Error).message) } }}>Revoke</button>}
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}
