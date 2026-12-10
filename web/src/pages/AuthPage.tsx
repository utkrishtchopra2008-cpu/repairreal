import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../state/AuthContext'
import { backendConfigured } from '../lib/supabase'
import { CATALOG } from '@shared/catalog.ts'
import WasherDiagram from '../components/WasherDiagram'
import { ErrorBox, Logo, Notice, Spinner } from '../components/ui'

export default function AuthPage({ mode }: { mode: 'login' | 'signup' }) {
  const { user, signIn, signUp } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const next = new URLSearchParams(location.search).get('next') || '/explore'
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/explore'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  if (user) return <Navigate to={safeNext} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setError(null); setInfo(null)
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) { setError('Enter a valid email address.'); return }
    if (password.length < 8) { setError('Use a password of at least 8 characters.'); return }
    setBusy(true)
    try {
      if (mode === 'login') {
        await signIn(email.trim(), password)
        navigate(safeNext, { replace: true })
      } else {
        const r = await signUp(email.trim(), password)
        if (r.needsConfirmation) setInfo('Check your inbox: we sent a confirmation link. Then sign in.')
        else navigate(safeNext, { replace: true })
      }
    } catch (err) {
      setError((err as Error).message)
    } finally { setBusy(false) }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-art">
        <div className="row"><Logo /><strong style={{ color: '#fff', fontSize: 18 }}>RepairPassport</strong></div>
        <WasherDiagram catalog={CATALOG[0]} diagnosedIds={['drain_pump']} />
        <div className="stack">
          <h1 style={{ color: '#fff' }}>Understand your product. Find the fault. Connect with repair.</h1>
          <p style={{ color: '#b9c5dc' }}>Explore an appliance's components, investigate a fault step by step, find repair help nearby, and keep a passport of every repair.</p>
        </div>
      </div>
      <div className="auth-form">
        <form className="card stack" onSubmit={submit} noValidate>
          <span className="eyebrow">{mode === 'login' ? 'Welcome back' : 'Create your account'}</span>
          <h2>{mode === 'login' ? 'Sign in' : 'Sign up'}</h2>
          {!backendConfigured && <Notice tone="danger" title="Backend not configured">Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in web/.env.local, then restart.</Notice>}
          <label className="field"><span>Email</span>
            <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field"><span>Password</span>
            <input className="input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            {mode === 'signup' && <span className="hint">At least 8 characters.</span>}
          </label>
          {error && <ErrorBox message={error} />}
          {info && <Notice tone="live">{info}</Notice>}
          <button className="btn signal block" disabled={busy || !backendConfigured}>{busy ? <Spinner label="Working" /> : null} {mode === 'login' ? 'Sign in' : 'Create account'}</button>
          <p className="small muted" style={{ textAlign: 'center' }}>
            {mode === 'login'
              ? <>New here? <Link to={`/signup${location.search}`}>Create an account</Link></>
              : <>Already have an account? <Link to={`/login${location.search}`}>Sign in</Link></>}
          </p>
        </form>
      </div>
    </div>
  )
}
