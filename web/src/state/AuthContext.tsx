import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'

interface AuthState {
  user: User | null
  session: Session | null
  loading: boolean
  signIn: (email: string, password: string) => Promise<void>
  signUp: (email: string, password: string) => Promise<{ needsConfirmation: boolean }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'That email and password do not match an account.'
  if (/email not confirmed/i.test(message)) return 'Confirm your email address first, using the link we sent you.'
  if (/already registered|already been registered/i.test(message)) return 'An account with this email already exists. Sign in instead.'
  if (/password should be at least/i.test(message)) return message
  if (/rate limit/i.test(message)) return 'Too many attempts. Please wait a minute and try again.'
  return message
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const value: AuthState = {
    user: session?.user ?? null,
    session,
    loading,
    async signIn(email, password) {
      if (!supabase) throw new Error('The backend is not configured.')
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw new Error(friendly(error.message))
    },
    async signUp(email, password) {
      if (!supabase) throw new Error('The backend is not configured.')
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin + '/login' },
      })
      if (error) throw new Error(friendly(error.message))
      return { needsConfirmation: !data.session }
    },
    async signOut() {
      // Clear per-session working state so the next person on this browser starts clean.
      localStorage.removeItem('rp.selectedProduct')
      sessionStorage.removeItem('rp.assessment')
      if (!supabase) return
      await supabase.auth.signOut()
    },
  }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth outside AuthProvider')
  return ctx
}
