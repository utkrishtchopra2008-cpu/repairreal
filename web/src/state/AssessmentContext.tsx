import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AssessmentResult, FollowUpQuestion } from '@shared/assessment-types.ts'
import type { AssessMode } from '../services/assessmentService'
import type { Scenario } from '../services/fixtures/washerScenarios'
import { useProduct } from './ProductContext'
import { useAuth } from './AuthContext'

/** Everything about the current assessment, kept while the user moves between sections. */
export interface AssessmentState {
  productKey: string | null
  step: 'describe' | 'questions' | 'results'
  mode: AssessMode
  scenarioId: Scenario['id'] | null
  model: string | null
  description: string
  errorCode: string
  observations: string
  /** Optional photo as a data URL; kept in memory only, never persisted. */
  image: string | null
  imageConsent: boolean
  symptoms: string[]
  questionNotes: string[]
  questions: FollowUpQuestion[]
  answers: Record<string, string>
  result: AssessmentResult | null
  activeCause: number | null
  savedToPassport: boolean
}

const blank = (productKey: string | null): AssessmentState => ({
  productKey, step: 'describe', mode: 'live', scenarioId: null, model: null,
  description: '', errorCode: '', observations: '', image: null, imageConsent: false,
  symptoms: [], questionNotes: [], questions: [], answers: {}, result: null, activeCause: null, savedToPassport: false,
})

interface Ctx {
  state: AssessmentState
  update: (patch: Partial<AssessmentState>) => void
  reset: () => void
  /** Component ids flagged by the current results. */
  diagnosedIds: string[]
  activeComponentId: string | null
}

const KEY = 'rp.assessment'
const AssessmentContext = createContext<Ctx | null>(null)

export function AssessmentProvider({ children }: { children: ReactNode }) {
  const { productKey } = useProduct()
  const { loading: authLoading } = useAuth()
  const [state, setState] = useState<AssessmentState>(() => {
    try {
      const raw = sessionStorage.getItem(KEY)
      if (raw) return { ...blank(null), ...JSON.parse(raw), image: null }
    } catch { /* ignore */ }
    return blank(productKey)
  })

  // A different product starts a fresh assessment.
  useEffect(() => {
    if (!authLoading && state.productKey !== productKey) setState(blank(productKey))
  }, [authLoading, productKey, state.productKey])

  useEffect(() => {
    const { image: _image, ...rest } = state
    void _image
    sessionStorage.setItem(KEY, JSON.stringify(rest))
  }, [state])

  const value = useMemo<Ctx>(() => {
    const diagnosedIds = [...new Set((state.result?.possibleCauses ?? []).map((c) => c.componentId).filter((x): x is string => Boolean(x)))]
    const active = state.activeCause !== null ? state.result?.possibleCauses[state.activeCause] : null
    return {
      state,
      update: (patch) => setState((s) => ({ ...s, ...patch })),
      reset: () => setState(blank(productKey)),
      diagnosedIds,
      activeComponentId: active?.componentId ?? null,
    }
  }, [state, productKey])

  return <AssessmentContext.Provider value={value}>{children}</AssessmentContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAssessment(): Ctx {
  const ctx = useContext(AssessmentContext)
  if (!ctx) throw new Error('useAssessment outside AssessmentProvider')
  return ctx
}
