import { useEffect, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { CATEGORY_LABELS } from '@shared/catalog.ts'
import WasherDiagram from '../components/WasherDiagram'
import ProductSelector from '../components/ProductSelector'
import { Badge, Notice } from '../components/ui'
import { useProduct } from '../state/ProductContext'
import { useAssessment } from '../state/AssessmentContext'
import { componentById, type CatalogModel } from '../services/catalogService'

export default function ExplorePage() {
  const { product, catalog, selectedComponentId, setSelectedComponentId } = useProduct()
  const { state, diagnosedIds, activeComponentId } = useAssessment()
  const [params, setParams] = useSearchParams()
  const changing = params.get('change') === '1'
  const panelRef = useRef<HTMLDivElement>(null)

  // Arriving from a diagnostic result: select the flagged component.
  const fromAssessment = params.get('component')
  useEffect(() => {
    if (fromAssessment && catalog?.components.some((c) => c.id === fromAssessment)) {
      setSelectedComponentId(fromAssessment)
    }
  }, [fromAssessment, catalog, setSelectedComponentId])

  if (!product || changing) {
    return (
      <div className="stack-lg">
        <div className="page-head">
          <div>
            <span className="eyebrow">01 · Explore product</span>
            <h1>Look inside your product</h1>
            <p>Choose an appliance to open its interactive component explorer. Your choice carries across fault assessment, repair search and its passport.</p>
          </div>
          {changing && product && <button className="btn secondary" onClick={() => setParams({})}>Keep {product.brand} {product.model}</button>}
        </div>
        <ProductSelector onDone={() => setParams({})} />
      </div>
    )
  }

  const selected = componentById(catalog, selectedComponentId)
  const activeCause = state.activeCause !== null ? state.result?.possibleCauses[state.activeCause] : null

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <span className="eyebrow">01 · Explore product · {CATEGORY_LABELS[product.category]}</span>
          <h1>{product.brand} {product.model}</h1>
          <div className="row" style={{ marginTop: 8 }}>
            <Badge tone="neutral" plain>Variant: {product.variant ?? 'unknown'}</Badge>
            {catalog ? <Badge tone="live">Supported model · {catalog.family}</Badge> : <Badge tone="warn">Unsupported model</Badge>}
          </div>
        </div>
        <div className="row">
          <Link className="btn secondary" to="/diagnose">Describe a problem</Link>
          <Link className="btn" to="/repair">Find repair help</Link>
        </div>
      </div>

      {!catalog && (
        <>
          <Notice tone="warn" title="Detailed component information unavailable for this model.">
            RepairPassport has no verified component data for {product.brand} {product.model}, so it does not show a diagram. Showing a generic one could be mistaken for this product's real internal layout.
            You can still describe a problem (the assessment will stay at general component level), find repair help, and keep this product's passport.
          </Notice>
          <div className="grid-3">
            <Link to="/diagnose" className="card flat" style={{ textDecoration: 'none' }}><span className="eyebrow">02</span><h3>Understand a problem</h3><p className="muted small">Guided questions and possible causes.</p></Link>
            <Link to="/repair" className="card flat" style={{ textDecoration: 'none' }}><span className="eyebrow">03</span><h3>Find repair help</h3><p className="muted small">Nearby businesses with sources.</p></Link>
            <Link to={product.passportId ? `/passport/${product.passportId}` : '/passport'} className="card flat" style={{ textDecoration: 'none' }}><span className="eyebrow">04</span><h3>Product passport</h3><p className="muted small">Documents, repairs, quotes, transfer.</p></Link>
          </div>
        </>
      )}

      {catalog && (
        <>
          {activeCause && activeCause.componentId && (
            <Notice tone={state.mode === 'live' ? 'live' : 'demo'} title={`Highlighted from your assessment: ${activeCause.cause}`}
              action={<Link className="btn secondary small" to="/diagnose">Back to assessment results</Link>}>
              Flagged components pulse yellow. This is a possible cause, not a confirmed fault.
            </Notice>
          )}
          <div className="explorer">
            <section className="bench" aria-labelledby="bench-title">
              <div className="bench-head">
                <div>
                  <span className="eyebrow">Interactive cutaway · schematic</span>
                  <div className="bench-title" id="bench-title">{catalog.components.length} components · select one to inspect</div>
                </div>
                <div className="legend" aria-hidden="true">
                  <span><i style={{ background: 'var(--signal)' }} />Selected</span>
                  <span><i style={{ background: '#6fe0c4' }} />Works with</span>
                  {diagnosedIds.length > 0 && <span><i style={{ background: '#ffd400' }} />Flagged by assessment</span>}
                </div>
              </div>
              <div className="bench-body">
                <div className="bench-svg">
                  <WasherDiagram
                    catalog={catalog}
                    selectedId={selectedComponentId ?? activeComponentId}
                    diagnosedIds={diagnosedIds}
                    onSelect={(id) => {
                      setSelectedComponentId(id)
                      if (window.matchMedia('(max-width: 1080px)').matches) panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    }}
                  />
                </div>
                <ComponentList catalog={catalog} selectedId={selectedComponentId ?? activeComponentId} diagnosedIds={diagnosedIds} onSelect={setSelectedComponentId} />
              </div>
              <div className="bench-foot">{catalog.architectureNote}</div>
            </section>

            <div ref={panelRef} className="detail-panel">
              {selected
                ? <ComponentPanel key={selected.id} catalog={catalog} componentId={selected.id} onSelect={setSelectedComponentId} flagged={diagnosedIds.includes(selected.id)} />
                : <ProductOverview catalog={catalog} />}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function ComponentList({ catalog, selectedId, diagnosedIds, onSelect }: { catalog: CatalogModel; selectedId: string | null; diagnosedIds: string[]; onSelect: (id: string) => void }) {
  return (
    <ul className="part-list" aria-label="Components">
      {catalog.components.map((c, i) => (
        <li key={c.id}>
          <button aria-current={c.id === selectedId} onClick={() => onSelect(c.id)}>
            <span className="num">{i + 1}</span>
            <span className="name">{c.name}</span>
            {diagnosedIds.includes(c.id) && <span className="flag" title="Flagged by assessment" aria-label="flagged by assessment" />}
          </button>
        </li>
      ))}
    </ul>
  )
}

function ProductOverview({ catalog }: { catalog: CatalogModel }) {
  return (
    <div className="card stack fade-in">
      <span className="eyebrow">Product identity</span>
      <h2>{catalog.brand} {catalog.model}</h2>
      <p className="muted small">{catalog.family}</p>
      <div className="specs">
        {catalog.specs.map((s) => (
          <div className="spec" key={s.label}>
            <div className="k">{s.label}</div>
            <div className="v">{s.value}</div>
            {s.source.url && <a href={s.source.url} target="_blank" rel="noreferrer noopener">Source ↗</a>}
          </div>
        ))}
      </div>
      <div className="detail-section">
        <h4>References</h4>
        <ul className="small">
          {catalog.references.map((r) => <li key={r.label}>{r.url ? <a href={r.url} target="_blank" rel="noreferrer noopener">{r.label}</a> : r.label}</li>)}
        </ul>
      </div>
      <Notice>Select a component in the diagram or the list to see what it does, how it fails, and what it works with.</Notice>
    </div>
  )
}

function ComponentPanel({ catalog, componentId, onSelect, flagged }: { catalog: CatalogModel; componentId: string; onSelect: (id: string | null) => void; flagged: boolean }) {
  const c = componentById(catalog, componentId)!
  const idx = catalog.components.findIndex((x) => x.id === c.id)
  const prev = catalog.components[(idx - 1 + catalog.components.length) % catalog.components.length]
  const next = catalog.components[(idx + 1) % catalog.components.length]
  return (
    <article className="card stack fade-in" aria-labelledby="comp-title">
      <div className="row-between">
        <span className="eyebrow">Component {idx + 1} of {catalog.components.length}</span>
        <div className="row" style={{ gap: 4 }}>
          <button className="btn ghost small" onClick={() => onSelect(prev.id)} aria-label={`Previous: ${prev.name}`}>← Prev</button>
          <button className="btn ghost small" onClick={() => onSelect(next.id)} aria-label={`Next: ${next.name}`}>Next →</button>
          <button className="btn ghost small" onClick={() => onSelect(null)} aria-label="Close component details">✕</button>
        </div>
      </div>
      <h2 id="comp-title">{c.name}</h2>
      <div className="row">
        <Badge tone="neutral" plain>Typical front-loader component</Badge>
        {flagged && <Badge tone="warn">Flagged as a possible cause</Badge>}
      </div>
      <div className="detail-thumb"><WasherDiagram catalog={catalog} focusId={c.id} /></div>
      <div className="detail-section"><h4>What it does</h4><p>{c.purpose}</p></div>
      <div className="detail-section"><h4>Role in operation</h4><p>{c.operation}</p></div>
      <div className="detail-section">
        <h4>Works with</h4>
        <div className="link-chips">
          {c.interactsWith.map((id) => {
            const o = componentById(catalog, id)
            return o ? <button key={id} onClick={() => onSelect(id)}>{o.name}</button> : null
          })}
        </div>
      </div>
      <div className="grid-2">
        <div className="detail-section"><h4>Common failure symptoms</h4><ul className="small">{c.symptoms.map((s) => <li key={s}>{s}</li>)}</ul></div>
        <div className="detail-section"><h4>Possible reasons for failure</h4><ul className="small">{c.failureReasons.map((s) => <li key={s}>{s}</li>)}</ul></div>
      </div>
      {c.safety && <Notice tone="warn" title="Safety">{c.safety}</Notice>}
      <div className="detail-section">
        <h4>Source</h4>
        <ul className="small muted">
          {c.sources.map((s) => <li key={s.label}>{s.url ? <a href={s.url} target="_blank" rel="noreferrer noopener">{s.label}</a> : s.label}</li>)}
        </ul>
      </div>
      <Link to="/diagnose" className="btn secondary">Something wrong with this part? Describe the problem</Link>
    </article>
  )
}
