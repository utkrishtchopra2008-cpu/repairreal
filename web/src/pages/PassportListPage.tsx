import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CATEGORY_LABELS } from '@shared/catalog.ts'
import { Badge, Empty, ErrorBox, formatDate, Spinner } from '../components/ui'
import { listProducts, type Product } from '../services/passportService'
import { catalogById } from '../services/catalogService'

export default function PassportListPage() {
  const [products, setProducts] = useState<Product[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = () => { setError(null); listProducts().then(setProducts).catch((e) => setError(e.message)) }
  useEffect(load, [])

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <span className="eyebrow">04 · Product passport</span>
          <h1>Your product passports</h1>
          <p>A private record for each product: its identity, documents, suspected faults, completed repairs, quotes and ownership transfers.</p>
        </div>
        <Link className="btn signal" to="/explore?change=1">Add a product</Link>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!products && !error && <div className="row muted"><Spinner /> Loading passports…</div>}
      {products && products.length === 0 && (
        <Empty title="No passports yet" action={<Link className="btn" to="/explore?change=1">Add your first product</Link>}>
          Add an appliance to start its digital passport.
        </Empty>
      )}
      {products && products.length > 0 && (
        <div className="passport-grid">
          {products.map((p) => (
            <Link key={p.id} to={`/passport/${p.id}`} className="card passport-card">
              <span className="eyebrow">{CATEGORY_LABELS[p.category]}</span>
              <h2>{p.brand} {p.model}</h2>
              <div className="row">
                <Badge tone="neutral" plain>{p.variant ?? 'Variant unknown'}</Badge>
                {catalogById(p.catalog_id) && <Badge tone="live" plain>Explorer available</Badge>}
              </div>
              <dl className="kv small">
                <dt>Purchased</dt><dd>{formatDate(p.purchase_date)}</dd>
                <dt>Warranty until</dt><dd>{formatDate(p.warranty_until)}</dd>
              </dl>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
