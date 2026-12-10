import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { CATEGORY_LABELS } from '@shared/catalog.ts'
import { useAuth } from '../state/AuthContext'
import { useProduct } from '../state/ProductContext'
import { useAssessment } from '../state/AssessmentContext'
import { Badge, Logo } from './ui'

const SECTIONS = [
  { to: '/explore', label: 'Explore Product', step: '01' },
  { to: '/diagnose', label: 'Understand a Problem', step: '02' },
  { to: '/repair', label: 'Find Repair Help', step: '03' },
  { to: '/passport', label: 'Product Passport', step: '04' },
]

export default function Layout() {
  const { user, signOut } = useAuth()
  const { product, catalog } = useProduct()
  const { state } = useAssessment()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  return (
    <>
      <a href="#main" className="sr-only">Skip to content</a>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/explore" className="brand"><Logo /> RepairPassport</Link>
          <nav className="nav" aria-label="Main sections">
            {SECTIONS.map((s) => (
              <NavLink key={s.to} to={s.to}>
                <span className="step" aria-hidden="true">{s.step}</span>{s.label}
              </NavLink>
            ))}
          </nav>
          <div className="user-menu">
            <Link to="/status" className="small">Status</Link>
            {user && <span className="user-email" title={user.email}>{user.email}</span>}
            <button className="btn secondary small" onClick={async () => { await signOut(); navigate('/login') }}>Sign out</button>
          </div>
        </div>
      </header>
      <div className="productbar" aria-live="polite">
        <div className="productbar-inner">
          <span className="label">Selected product</span>
          {product ? (
            <>
              <strong>{product.brand} {product.model}</strong>
              <span className="muted">{product.variant ?? 'variant unknown'} · {CATEGORY_LABELS[product.category]}</span>
              {catalog ? <Badge tone="live" plain>Supported model</Badge> : <Badge tone="neutral" plain>Not in catalog</Badge>}
              {product.passportId ? <Link to={`/passport/${product.passportId}`} className="small">Open passport</Link> : <Badge tone="neutral" plain>Not saved to a passport</Badge>}
              {state.result && <Badge tone={state.mode === 'live' ? 'live' : 'demo'} plain>Assessment ready</Badge>}
              <Link to="/explore?change=1" className="small" style={{ marginLeft: 'auto' }}>Change product</Link>
            </>
          ) : (
            <>
              <span className="muted">None yet</span>
              <Link to="/explore" className="small">Choose a product to start</Link>
            </>
          )}
        </div>
      </div>
      <main id="main" className="page">
        <Outlet />
      </main>
    </>
  )
}
