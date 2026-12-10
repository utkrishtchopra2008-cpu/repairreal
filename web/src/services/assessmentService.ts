// Fault-assessment adapter. "live" calls the `assess` Edge Function (Claude,
// server-side key). "demo" uses the labelled fixtures in ./fixtures. The UI
// picks the mode explicitly; a failed live call is never replaced by a
// fixture behind the user's back.
import type { AssessmentResult, ProductContext, QuestionsResult } from '@shared/assessment-types.ts'
import { invokeFunction } from '../lib/supabase'
import { fixtureAssessment, fixtureQuestions, SCENARIOS, type Scenario } from './fixtures/washerScenarios'

export type AssessMode = 'live' | 'demo'

export interface AssessInput {
  product: ProductContext
  description: string
  errorCode: string
  observations: string
  image: string | null
}

export interface QuestionsOutcome { mode: AssessMode; model?: string; scenarioId?: Scenario['id']; result: QuestionsResult }
export interface AssessmentOutcome { mode: AssessMode; model?: string; scenarioId?: Scenario['id']; result: AssessmentResult }

export async function liveQuestions(input: AssessInput): Promise<QuestionsOutcome> {
  const r = await invokeFunction<{ model: string; result: QuestionsResult }>('assess', { stage: 'questions', ...input })
  return { mode: 'live', model: r.model, result: r.result }
}

export async function liveAssessment(input: AssessInput, answers: { questionId: string; question: string; answer: string }[]): Promise<AssessmentOutcome> {
  const r = await invokeFunction<{ model: string; result: AssessmentResult }>('assess', { stage: 'assessment', ...input, answers })
  return { mode: 'live', model: r.model, result: r.result }
}

export function demoScenarios(): Scenario[] {
  return SCENARIOS
}

export function demoQuestions(scenarioId: Scenario['id']): QuestionsOutcome {
  const s = SCENARIOS.find((x) => x.id === scenarioId)!
  return { mode: 'demo', scenarioId, result: fixtureQuestions(s) }
}

export function demoAssessment(scenarioId: Scenario['id'], answers: Record<string, string>, hasCatalog: boolean): AssessmentOutcome {
  const s = SCENARIOS.find((x) => x.id === scenarioId)!
  return { mode: 'demo', scenarioId, result: fixtureAssessment(s, answers, hasCatalog) }
}
