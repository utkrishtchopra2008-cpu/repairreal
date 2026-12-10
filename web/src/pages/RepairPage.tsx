import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CATEGORY_LABELS, type ProductCategory } from '@shared/catalog.ts'
import { Badge, Empty, ErrorBox, Notice, Spinner } from '../components/ui'
import { useProduct } from '../state/ProductContext'
import { useAssessment } from '../state/AssessmentContext'
import { demoShops, enrichShop, searchShops, type ShopEnrichResponse, type ShopResult, type ShopSearchResponse } from '../services/shopService'
import { isFunctionError } from '../lib/supabase'

const ShopMap = lazy(() => import('../components/ShopMap'))

const TIER = {
  lists_brand: { label: 'Lists your brand', tone: 'live' },
  lists_category: { label: 'Lists this appliance type', tone: 'neutral' },
  nearby_listing: { label: 'Nearby business', tone: 'neutral' },
} as const
const PROVIDER: Record<string, string> = {
  openstreetmap: 'OpenStreetMap', tinyfish_search: 'TinyFish web search', tinyfish_agent: 'TinyFish website extraction', demo: 'Fictional demo data',
}

type GeoState = 'idle' | 'asking' | 'granted' | 'denied' | 'unavailable'

export default function RepairPage() {
  const { product } = useProduct()
  const { state: assessment } = useAssessment()
  const [locality, setLocality] = useState('')
  const [coords, setCoords] = useState<{ lat: number; lon: number } | null>(null)
  const [geo, setGeo] = useState<GeoState>('idle')
  const [radius, setRadius] = useState(8)
  const [category, setCategory] = useState<ProductCategory>(product?.category ?? 'washing_machine')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(null)
  const [resp, setResp] = useState<ShopSearchResponse | null>(null)
  const [demo, setDemo] = useState<ShopResult[] | null>(null)
  const [view, setView] = useState<'list' | 'map'>('list')
  const [filterTier, setFilterTier] = useState<'all' | 'category' | 'brand'>('all')
  const [text, setText] = useState('')
  const [sort, setSort] = useState<'distance' | 'relevance'>('distance')
  const [enriched, setEnriched] = useState<Record<string, ShopEnrichResponse | { error: string } | 'loading'>>({})

  const brand = product?.brand ?? ''

  function useMyLocation() {
    if (!('geolocation' in navigator)) { setGeo('unavailable'); return }
    setGeo('asking')
    navigator.geolocation.getCurrentPosition(
      (p) => { setCoords({ lat: p.coords.latitude, lon: p.coords.longitude }); setLocality(''); setGeo('granted') },
      (err) => { setGeo(err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable') },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    )
  }

  async function search(e?: FormEvent) {
    e?.preventDefault()
    if (!locality.trim() && !coords) { setError({ code: 'validation', message: 'Enter a locality or postcode, or use your location.' }); return }
    setBusy(true); setError(null); setDemo(null)
    try {
      const r = await searchShops({
        locality: coords ? undefined : locality.trim(), lat: coords?.lat, lon: coords?.lon, radiusKm: radius, category, brand: brand || undefined,
      })
      setResp(r)
    } catch (err) {
      setResp(null)
      setError(isFunctionError(err) ? err : { code: 'unknown', message: (err as Error).message })
    } finally { setBusy(false) }
  }

  async function enrich(s: ShopResult) {
    if (!s.website) return
    setEnriched((m) => ({ ...m, [s.id]: 'loading' }))
    try {
      const r = await enrichShop(s.website, category, brand || undefined)
      setEnriched((m) => ({ ...m, [s.id]: r }))
    } catch (err) {
      setEnriched((m) => ({ ...m, [s.id]: { error: isFunctionError(err) ? err.message : (err as Error).message } }))
    }
  }

  const results = demo ?? resp?.results ?? []
  const hasDistances = results.some((s) => s.distanceKm !== null)
  const effectiveSort = hasDistances ? sort : 'relevance'
  const shown = useMemo(() => {
    let list = results.filter((s) =>
      (filterTier === 'all' || (filterTier === 'brand' ? s.tier === 'lists_brand' : s.tier !== 'nearby_listing')) &&
      (!text || `${s.name} ${s.snippet ?? ''} ${s.address ?? ''}`.toLowerCase().includes(text.toLowerCase())))
    const rank = { lists_brand: 0, lists_category: 1, nearby_listing: 2 }
    list = [...list].sort((a, b) => effectiveSort === 'distance'
      ? (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || rank[a.tier] - rank[b.tier]
      : rank[a.tier] - rank[b.tier] || (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity))
    return list
  }, [results, filterTier, text, effectiveSort])
  const origin = resp?.origin.lat != null && resp?.origin.lon != null ? { lat: resp.origin.lat, lon: resp.origin.lon } : null

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <span className="eyebrow">03 · Find repair help</span>
          <h1>Find someone who can repair it</h1>
          <p>Search public listings near you. Results show where each detail came from. A listing is not a guarantee that a business services your model or stocks the part.</p>
        </div>
        {assessment.result && <Link className="btn secondary" to="/diagnose">Prepare a repair request first</Link>}
      </div>

      <div className="shop-layout">
        <form className="card stack" onSubmit={search} noValidate>
          <h2>Where are you?</h2>
          <label className="field">
            <span>Locality or postcode</span>
            <input className="input" value={locality} onChange={(e) => { setLocality(e.target.value); setCoords(null); if (geo === 'granted') setGeo('idle') }} placeholder="e.g. SW1A 1AA or Manchester" maxLength={120} disabled={busy} />
          </label>
          <button type="button" className="btn secondary" onClick={useMyLocation} disabled={geo === 'asking'}>
            {geo === 'asking' ? <Spinner label="Locating" /> : '⌖'} Use my location
          </button>
          {geo === 'granted' && <p className="small" role="status">Using your current location (approximate). It is sent only with this search.</p>}
          {geo === 'denied' && <Notice tone="warn" title="Location permission denied">No problem: type a locality or postcode instead. You can change the permission in your browser settings.</Notice>}
          {geo === 'unavailable' && <Notice tone="warn" title="Location unavailable">Your browser could not provide a location. Enter a locality or postcode.</Notice>}
          <div className="grid-2">
            <label className="field">
              <span>Appliance</span>
              <select className="select" value={category} onChange={(e) => setCategory(e.target.value as ProductCategory)}>
                {(Object.keys(CATEGORY_LABELS) as ProductCategory[]).map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Radius</span>
              <select className="select" value={radius} onChange={(e) => setRadius(Number(e.target.value))}>
                {[3, 8, 15, 25].map((r) => <option key={r} value={r}>{r} km</option>)}
              </select>
            </label>
          </div>
          {brand && <p className="small muted">Brand from your selected product: <strong>{brand}</strong></p>}
          <button className="btn signal" disabled={busy}>{busy ? <Spinner label="Searching" /> : null} Search</button>
          <p className="small muted">Searches go to the RepairPassport server, which queries OpenStreetMap and, if configured, TinyFish. Nothing is sent to repair shops.</p>
        </form>

        <section className="stack" aria-live="polite" aria-busy={busy}>
          {error && error.code !== 'validation' && (
            <ErrorBox message={error.message} onRetry={() => search()} />
          )}
          {error?.code === 'validation' && <Notice tone="warn">{error.message}</Notice>}
          {error && error.code !== 'validation' && !demo && (
            <Notice tone="demo" title="Live search unavailable" action={<button className="btn small" onClick={() => setDemo(demoShops(brand))}>Show fictional demo listings</button>}>
              You can view clearly labelled fictional listings to see how results look. They are not real businesses.
            </Notice>
          )}
          {resp && !demo && resp.results.length === 0 && resp.providers.some((p) => p.status === 'error') && (
            <Notice tone="warn" title="A live source could not be reached"
              action={<div className="row"><button className="btn small" onClick={() => search()}>Retry search</button><button className="btn secondary small" onClick={() => setDemo(demoShops(brand))}>Show fictional demo listings</button></div>}>
              Public map servers are sometimes busy. Retrying in a moment usually works. Demo listings are fictional and labelled as such.
            </Notice>
          )}
          {demo && <Notice tone="demo" title="Fictional demo listings">These businesses do not exist. They only show how results are presented.</Notice>}

          {resp && !demo && (
            <div className="card flat stack small">
              <div className="row-between">
                <span><strong>Near:</strong> {resp.origin.label}</span>
                {resp.cached && <Badge tone="neutral" plain>Cached result</Badge>}
              </div>
              <div className="row">
                {resp.providers.map((p) => (
                  <span key={p.name} className={`badge wrap ${p.status === 'ok' ? 'live' : p.status === 'unconfigured' ? 'warn' : p.status === 'error' ? 'danger' : 'neutral'}`}>
                    {p.name}: {p.status}{p.detail ? ` (${p.detail})` : ''}
                  </span>
                ))}
              </div>
            </div>
          )}

          {(resp || demo) && (
            <div className="row-between">
              <div className="row">
                <input className="input" style={{ width: 200 }} placeholder="Search results" value={text} onChange={(e) => setText(e.target.value)} aria-label="Search within results" />
                <div className="chips" role="group" aria-label="Filter by relevance">
                  <button className="chip" aria-pressed={filterTier === 'all'} onClick={() => setFilterTier('all')}>All</button>
                  <button className="chip" aria-pressed={filterTier === 'category'} onClick={() => setFilterTier('category')}>Lists {CATEGORY_LABELS[category].toLowerCase()}</button>
                  {brand && <button className="chip" aria-pressed={filterTier === 'brand'} onClick={() => setFilterTier('brand')}>Lists {brand}</button>}
                </div>
              </div>
              <div className="row">
                <label className="small">Sort{' '}
                  <select className="select" style={{ width: 'auto', display: 'inline-block', padding: '6px 8px' }} value={effectiveSort} onChange={(e) => setSort(e.target.value as 'distance' | 'relevance')}>
                    <option value="distance" disabled={!hasDistances}>Distance{hasDistances ? '' : ' (no coordinates)'}</option>
                    <option value="relevance">Relevance</option>
                  </select>
                </label>
                <div className="tabs" role="tablist" aria-label="View">
                  <button role="tab" aria-selected={view === 'list'} onClick={() => setView('list')}>List</button>
                  <button role="tab" aria-selected={view === 'map'} onClick={() => setView('map')} disabled={!!demo}>Map</button>
                </div>
              </div>
            </div>
          )}

          {!resp && !demo && !error && !busy && (
            <Empty title="Search to see repair businesses">Enter your locality, or share your location, to find nearby repair listings with their sources.</Empty>
          )}
          {busy && <div className="card row"><Spinner /> Searching OpenStreetMap{''} and web sources…</div>}
          {(resp || demo) && shown.length === 0 && !busy && !(resp && !demo && resp.results.length === 0 && resp.providers.some((p) => p.status === 'error')) && (
            <Empty title="No matching listings">Try a larger radius, a nearby town, or remove filters. Repair businesses are not always listed on public maps.</Empty>
          )}

          {view === 'map' && resp && !demo && shown.length > 0 && (
            <Suspense fallback={<div className="card row"><Spinner /> Loading map…</div>}>
              <ShopMap origin={origin} shops={shown} />
              <p className="small muted">Only listings with real coordinates (from OpenStreetMap) appear on the map. Web results have no coordinates.</p>
            </Suspense>
          )}

          {view === 'list' && shown.map((s) => {
            const e = enriched[s.id]
            const dir = s.lat !== null && s.lon !== null
              ? `https://www.openstreetmap.org/directions?to=${s.lat}%2C${s.lon}`
              : s.address && s.source.provider !== 'demo' ? `https://www.openstreetmap.org/search?query=${encodeURIComponent(`${s.name} ${s.address}`)}` : null
            return (
              <article key={s.id} className="card shop-card">
                <div className="row-between">
                  <h3>{s.name}</h3>
                  <div className="row" style={{ gap: 6 }}>
                    <Badge tone={TIER[s.tier].tone}>{TIER[s.tier].label}</Badge>
                    <Badge tone={s.source.provider === 'demo' ? 'demo' : 'neutral'} plain>{s.source.provider === 'demo' ? 'Fictional' : 'Unverified listing'}</Badge>
                  </div>
                </div>
                <div className="shop-meta">
                  {s.distanceKm !== null && <span><strong>{s.distanceKm} km</strong> away</span>}
                  {s.address && <span>{s.address}</span>}
                  {s.phone && <span>☎ <a href={`tel:${s.phone.replace(/\s+/g, '')}`}>{s.phone}</a></span>}
                </div>
                {s.snippet && <p className="small muted">{s.snippet}</p>}
                {(s.categories.length > 0 || s.brandsListed.length > 0) && (
                  <p className="small">
                    {s.categories.length > 0 && <>Mentions: {s.categories.join(', ')}. </>}
                    {s.brandsListed.length > 0 && <>Brand mentioned: {s.brandsListed.join(', ')}.</>}
                  </p>
                )}
                <p className="small" style={{ color: 'var(--signal-ink)' }}>Contact to confirm service and parts availability.</p>
                {e && e !== 'loading' && 'error' in e && <p className="small" style={{ color: 'var(--danger)' }}>{e.error}</p>}
                {e && e !== 'loading' && 'extracted' in e && (
                  <div className="notice small" style={{ display: 'block' }}>
                    <strong>What the business website states</strong> <span className="muted">(extracted by TinyFish, {new Date(e.source.retrievedAt).toLocaleDateString()}, not verified)</span>
                    <ul>
                      {e.extracted.address && <li>Address: {e.extracted.address}</li>}
                      {e.extracted.phone && <li>Phone: <a href={`tel:${e.extracted.phone.replace(/\s+/g, '')}`}>{e.extracted.phone}</a></li>}
                      <li>Appliance types listed: {e.extracted.applianceCategoriesListed.join(', ') || 'none stated'}</li>
                      <li>Brands listed: {e.extracted.brandsListed.join(', ') || 'none stated'}</li>
                      {e.extracted.servicesSummary && <li>{e.extracted.servicesSummary}</li>}
                    </ul>
                  </div>
                )}
                <div className="shop-actions">
                  {s.website && <a className="btn secondary small" href={s.website} target="_blank" rel="noreferrer noopener">Website ↗</a>}
                  {s.email && <a className="btn secondary small" href={`mailto:${s.email}`}>Email</a>}
                  {dir && <a className="btn secondary small" href={dir} target="_blank" rel="noreferrer noopener">Directions ↗</a>}
                  {s.website && s.source.provider !== 'demo' && !e && (
                    <button className="btn ghost small" onClick={() => enrich(s)}>Read services from website</button>
                  )}
                  {e === 'loading' && <span className="row small"><Spinner /> Reading website (can take ~30 s)…</span>}
                </div>
                <p className="small muted">
                  Source: {s.source.url ? <a href={s.source.url} target="_blank" rel="noreferrer noopener">{PROVIDER[s.source.provider]}</a> : PROVIDER[s.source.provider]}
                  {' · '}retrieved {new Date(s.source.retrievedAt).toLocaleDateString()}
                </p>
              </article>
            )
          })}
        </section>
      </div>
    </div>
  )
}
