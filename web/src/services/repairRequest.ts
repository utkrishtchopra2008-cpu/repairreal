// Repair request generation adapter. Deterministic and local: it only
// re-arranges what the user entered and what the assessment returned, and
// keeps the two clearly apart. It never sends anything anywhere.
import type { AssessmentState } from '../state/AssessmentContext'
import type { SelectedProduct } from '../state/ProductContext'
import { CATEGORY_LABELS } from '@shared/catalog.ts'

export interface RepairRequest {
  generatedAt: string
  product: { brand: string; model: string; variant: string; category: string }
  userProvided: {
    problemDescription: string
    errorCode: string | null
    observations: string | null
    followUpAnswers: { question: string; answer: string }[]
    photoAttached: boolean
  }
  suggestions: {
    source: string
    summary: string
    possibleCauses: { cause: string; relatedComponent: string; status: string; professionalInspection: string }[]
  } | null
  limitations: string[]
}

const STATUS: Record<string, string> = {
  possible_cause: 'Possible cause',
  needs_inspection: 'Needs inspection',
  insufficient_information: 'Insufficient information',
}

export function buildRepairRequest(product: SelectedProduct, a: AssessmentState): RepairRequest {
  return {
    generatedAt: new Date().toISOString(),
    product: {
      brand: product.brand,
      model: product.model,
      variant: product.variant ?? 'Unknown',
      category: CATEGORY_LABELS[product.category],
    },
    userProvided: {
      problemDescription: a.description.trim(),
      errorCode: a.errorCode.trim() || null,
      observations: a.observations.trim() || null,
      followUpAnswers: a.questions.filter((q) => a.answers[q.id]).map((q) => ({ question: q.question, answer: a.answers[q.id] })),
      photoAttached: Boolean(a.image),
    },
    suggestions: a.result ? {
      source: a.mode === 'live' ? `AI-generated suggestions (RepairPassport assessment${a.model ? `, ${a.model}` : ''})` : 'Demonstration fixture (rule-based example, not AI)',
      summary: a.result.summary,
      possibleCauses: a.result.possibleCauses.map((c) => ({
        cause: c.cause,
        relatedComponent: c.componentName,
        status: STATUS[c.status] ?? c.status,
        professionalInspection: c.professionalInspection,
      })),
    } : null,
    limitations: [
      'The owner has not confirmed any fault. The suggested causes are unverified and need a professional inspection.',
      'No parts have been ordered. Please confirm the fault and part compatibility before quoting for parts.',
      ...(a.result?.limitations ?? []),
    ],
  }
}

export function repairRequestText(r: RepairRequest): string {
  const L: string[] = []
  L.push('REPAIR REQUEST')
  L.push(`Prepared with RepairPassport on ${new Date(r.generatedAt).toLocaleString()}`)
  L.push('')
  L.push('PRODUCT')
  L.push(`  Brand:    ${r.product.brand}`)
  L.push(`  Model:    ${r.product.model}`)
  L.push(`  Variant:  ${r.product.variant}`)
  L.push(`  Category: ${r.product.category}`)
  L.push('')
  L.push('== PROVIDED BY THE OWNER ==')
  L.push('Problem description:')
  L.push(`  ${r.userProvided.problemDescription || '(not provided)'}`)
  L.push(`Error code: ${r.userProvided.errorCode ?? 'none shown'}`)
  if (r.userProvided.observations) {
    L.push('Observations:')
    L.push(`  ${r.userProvided.observations}`)
  }
  if (r.userProvided.followUpAnswers.length) {
    L.push('Answers to follow-up questions:')
    r.userProvided.followUpAnswers.forEach((x) => L.push(`  - ${x.question}\n    -> ${x.answer}`))
  }
  if (r.userProvided.photoAttached) L.push('A photo was used during the assessment (available on request).')
  L.push('')
  if (r.suggestions) {
    L.push(`== SUGGESTED, NOT CONFIRMED: ${r.suggestions.source.toUpperCase()} ==`)
    L.push(r.suggestions.summary)
    r.suggestions.possibleCauses.forEach((c, i) => {
      L.push(`  ${i + 1}. ${c.cause}`)
      L.push(`     Related component: ${c.relatedComponent} | ${c.status} | Professional inspection: ${c.professionalInspection}`)
    })
    L.push('')
  }
  L.push('== LIMITATIONS ==')
  r.limitations.forEach((l) => L.push(`  - ${l}`))
  L.push('')
  L.push('Please contact me to confirm whether you service this model, your call-out charge, and parts availability.')
  return L.join('\n')
}
