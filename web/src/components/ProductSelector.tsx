import { useEffect, useState, type FormEvent } from 'react'
import { CATEGORY_LABELS, type ProductCategory } from '@shared/catalog.ts'
import { useProduct } from '../state/ProductContext'
import { matchProduct, supportedModels } from '../services/catalogService'
import { createProduct, listProducts, type Product } from '../services/passportService'
import { Badge, ErrorBox, Spinner } from './ui'

const CATEGORIES = Object.keys(CATEGORY_LABELS) as ProductCategory[]

export default function ProductSelector({ onDone }: { onDone?: () => void }) {
  const { selectProduct } = useProduct()
  const [saved, setSaved] = useState<Product[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [brand, setBrand] = useState('')
  const [model, setModel] = useState('')
  const [variant, setVariant] = useState('')
  const [variantUnknown, setVariantUnknown] = useState(false)
  const [category, setCategory] = useState<ProductCategory>('washing_machine')
  const [saveToPassport, setSaveToPassport] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [touched, setTouched] = useState(false)

  const load = () => {
    setLoadError(null)
    listProducts().then(setSaved).catch((e) => setLoadError(e.message))
  }
  useEffect(load, [])

  const match = brand && model ? matchProduct(brand, model) : null
  const demo = supportedModels()[0]

  async function submit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (!brand.trim() || !model.trim() || (!variantUnknown && !variant.trim())) return
    setBusy(true)
    setError(null)
    try {
      const catalogId = match && match.category === category ? match.id : null
      let passportId: string | null = null
      if (saveToPassport) {
        const p = await createProduct({
          brand: brand.trim(), model: model.trim(), variant: variantUnknown ? null : variant.trim(), variant_unknown: variantUnknown,
          category, catalog_id: catalogId, serial_number: null, purchase_date: null, retailer: null, warranty_until: null, notes: null,
        })
        passportId = p.id
      }
      selectProduct({ passportId, brand: brand.trim(), model: model.trim(), variant: variantUnknown ? null : variant.trim(), variantUnknown, category, catalogId })
      onDone?.()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  function pickSaved(p: Product) {
    selectProduct({ passportId: p.id, brand: p.brand, model: p.model, variant: p.variant, variantUnknown: p.variant_unknown, category: p.category })
    onDone?.()
  }

  function fillDemo() {
    setBrand(demo.brand)
    setModel(demo.model)
    setCategory(demo.category)
    setVariant('')
    setVariantUnknown(true)
  }

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <form className="card stack" onSubmit={submit} noValidate>
        <div className="row-between">
          <h2>Add a product</h2>
          <button type="button" className="btn ghost small" onClick={fillDemo}>Use supported demo model</button>
        </div>
        <p className="muted small">Enter what is printed on the rating plate (usually inside the door rim or on the back).</p>
        <div className="grid-2">
          <label className="field">
            <span>Brand</span>
            <input className="input" value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Bosch" autoComplete="off" required aria-invalid={touched && !brand.trim()} maxLength={80} />
          </label>
          <label className="field">
            <span>Exact model</span>
            <input className="input mono" value={model} onChange={(e) => setModel(e.target.value)} placeholder="e.g. WAN28281GB" autoComplete="off" required aria-invalid={touched && !model.trim()} maxLength={80} />
          </label>
        </div>
        <div className="grid-2">
          <label className="field">
            <span>Version / variant</span>
            <input className="input mono" value={variant} onChange={(e) => setVariant(e.target.value)} disabled={variantUnknown} placeholder={variantUnknown ? 'Unknown' : 'e.g. FD 0123 or /01'} aria-invalid={touched && !variantUnknown && !variant.trim()} maxLength={80} />
          </label>
          <label className="field">
            <span>Category</span>
            <select className="select" value={category} onChange={(e) => setCategory(e.target.value as ProductCategory)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
            </select>
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={variantUnknown} onChange={(e) => setVariantUnknown(e.target.checked)} />
          <span>I don't know the version or variant</span>
        </label>
        {touched && (!brand.trim() || !model.trim() || (!variantUnknown && !variant.trim())) && (
          <p className="small" style={{ color: 'var(--danger)' }} role="alert">Enter the brand, the exact model, and a variant (or tick "I don't know").</p>
        )}
        {brand && model && (
          <div className="row small" aria-live="polite">
            {match && match.category === category
              ? <><Badge tone="live">Supported model</Badge><span className="muted">{match.family}: interactive component explorer available.</span></>
              : <><Badge tone="neutral">Not in catalog</Badge><span className="muted">You can still save it, assess problems and find repair help.</span></>}
          </div>
        )}
        <label className="check">
          <input type="checkbox" checked={saveToPassport} onChange={(e) => setSaveToPassport(e.target.checked)} />
          <span>Create a Product Passport for it (private to your account)</span>
        </label>
        {error && <ErrorBox message={error} />}
        <button className="btn signal" disabled={busy}>{busy ? <Spinner label="Saving" /> : null} Select product</button>
      </form>

      <section className="card stack" aria-labelledby="saved-h">
        <h2 id="saved-h">Your passports</h2>
        {loadError && <ErrorBox message={loadError} onRetry={load} />}
        {!saved && !loadError && <div className="row muted"><Spinner /> Loading your products…</div>}
        {saved && saved.length === 0 && <p className="muted small">No saved products yet. Products you add appear here.</p>}
        {saved && saved.length > 0 && (
          <ul className="stack" style={{ listStyle: 'none', padding: 0, gap: 8 }}>
            {saved.map((p) => (
              <li key={p.id}>
                <button className="btn secondary block" style={{ justifyContent: 'space-between' }} onClick={() => pickSaved(p)}>
                  <span><strong>{p.brand} {p.model}</strong> <span className="muted small">{p.variant ?? 'variant unknown'}</span></span>
                  <span className="small muted">{CATEGORY_LABELS[p.category]}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <hr className="divider" />
        <div className="stack small">
          <span className="eyebrow">Supported for component exploration</span>
          {supportedModels().map((m) => (
            <div key={m.id} className="row"><Badge tone="live" plain>Supported</Badge> <strong>{m.brand} {m.model}</strong> <span className="muted">{m.family}</span></div>
          ))}
        </div>
      </section>
    </div>
  )
}
