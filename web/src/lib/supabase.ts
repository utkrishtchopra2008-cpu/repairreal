import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** Null when the public Supabase settings are missing; the UI shows that state. */
export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true } }) : null

export const backendConfigured = supabase !== null

export function requireSupabase(): SupabaseClient {
  if (!supabase) throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.')
  return supabase
}

export interface FunctionError { code: string; message: string; status: number }

/**
 * Calls an Edge Function and returns its JSON body, or throws a FunctionError
 * that keeps the server's error code so the UI can show the right state.
 */
export async function invokeFunction<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const sb = requireSupabase()
  const { data, error } = await sb.functions.invoke(name, { body })
  if (!error) return data as T
  const ctx = (error as { context?: Response }).context
  let status = 0
  let code = 'network'
  let message = 'Could not reach the server. Check your connection and retry.'
  if (ctx && typeof ctx.status === 'number') {
    status = ctx.status
    try {
      const j = await ctx.json()
      code = j?.error?.code ?? `http_${status}`
      message = j?.error?.message ?? message
    } catch {
      code = status === 404 ? 'not_deployed' : `http_${status}`
      message = status === 404 ? `The "${name}" function is not deployed on this Supabase project.` : `Server error (${status}).`
    }
  }
  throw { code, message, status } satisfies FunctionError
}

export function isFunctionError(e: unknown): e is FunctionError {
  return typeof e === 'object' && e !== null && 'code' in e && 'message' in e
}
