import { useMemo, useState, type ChangeEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import WasherDiagram from '../components/WasherDiagram'
import { Badge, download, Empty, ErrorBox, ModeBadge, Notice, Spinner } from '../components/ui'
import { useProduct } from '../state/ProductContext'
import { useAssessment } from '../state/AssessmentContext'
import {
  demoAssessment, demoQuestions, demoScenarios, liveAssessment, liveQuestions, type AssessInput,
} from '../services/assessmentService'
import { matchScenario } from '../services/fixtures/washerScenarios'
import { buildRepairRequest, repairRequestText } from '../services/repairRequest'
import { createServiceRecord, saveAssessment } from '../services/passportService'
import { isFunctionError, type FunctionError } from '../lib/supabase'

const STATUS_LABEL = { possible_cause: 'Possible cause', needs_inspection: 'Needs inspection', insufficient_information: 'Insufficient information' } as const
const STATUS_TONE = { possible_cause: 'warn', needs_inspection: 'neutral', insufficient_information: 'neutral' } as const
const INSPECTION_LABEL = { required: 'Professional inspection required', recommended: 'Professional inspection recommended', optional: 'Owner-safe checks first' } as const
const MAX_IMAGE = 4 * 1024 * 1024

export default function DiagnosePage() {
  const { product, catalog } = useProduct()
  const { state, update, reset } = useAssessment()
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<FunctionError | null>(null)
  const [showRequest, setShowRequest] = useState(false)
  const [saveMsg, setSaveMsg] = useState<string | null>(null)
  const [otherText, setOtherText] = useState<Record<string, string>>({})

  const isWasher = product?.category === 'washing_machine'
  const suggestedScenario = useMemo(() => (isWasher ? matchScenario(state.description) : null), [isWasher, state.description])

  if (!product) {
    return <Empty title="Choose a product first" action={<Link className="btn" to="/explore">Choose a product</Link>}>The assessment uses your product's model and component information.</Empty>
  }

  const input: AssessInput = {
    product: { brand: product.brand, model: product.model, variant: product.variant, category: product.category, catalogId: product.catalogId },
    description: state.description, errorCode: state.errorCode, observations: state.observations,
    image: state.imageConsent ? state.image : null,
  }

  async function startLive() {
    if (state.description.trim().length < 8) { setError({ code: 'validation', message: 'Describe the problem in a sentence or two.', status: 0 }); return }
    setBusy(true); setError(null)
    try {
      const r = await liveQuestions(input)
      update({ step: 'questions', mode: 'live', model: r.model ?? null, scenarioId: null, symptoms: r.result.symptoms, questionNotes: r.result.notes, questions: r.result.questions, answers: {}, result: null, activeCause: null, savedToPassport: false })
    } catch (e) {
      setError(isFunctionError(e) ? e : { code: 'unknown', message: (e as Error).message, status: 0 })
    } finally { setBusy(false) }
  }

  function startDemo(id: 'no_drain' | 'no_spin' | 'vibration', fillExample = false) {
    const s = demoScenarios().find((x) => x.id === id)!
    const r = demoQuestions(id)
    setError(null)
    update({
      step: 'questions', mode: 'demo', model: null, scenarioId: id,
      description: fillExample || !state.description.trim() ? s.example : state.description,
      symptoms: r.result.symptoms, questionNotes: r.result.notes, questions: r.result.questions, answers: {}, result: null, activeCause: null, savedToPassport: false,
    })
  }

  async function finish() {
    setBusy(true); setError(null)
    try {
      if (state.mode === 'demo' && state.scenarioId) {
        const r = demoAssessment(state.scenarioId, state.answers, Boolean(catalog))
        update({ step: 'results', result: r.result, activeCause: 0 })
      } else {
        const answers = state.questions.filter((q) => state.answers[q.id]).map((q) => ({ questionId: q.id, question: q.question, answer: state.answers[q.id] }))
        const r = await liveAssessment(input, answers)
        update({ step: 'results', result: r.result, model: r.model ?? state.model, activeCause: r.result.possibleCauses.length ? 0 : null })
      }
    } catch (e) {
      setError(isFunctionError(e) ? e : { code: 'unknown', message: (e as Error).message, status: 0 })
    } finally { setBusy(false) }
  }

  function onImage(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (!f) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(f.type)) { setError({ code: 'validation', message: 'Photos must be JPEG, PNG or WebP.', status: 0 }); return }
    if (f.size > MAX_IMAGE) { setError({ code: 'validation', message: 'Photos must be 4 MB or smaller.', status: 0 }); return }
    const reader = new FileReader()
    reader.onload = () => update({ image: String(reader.result) })
    reader.readAsDataURL(f)
  }

  async function saveToPassport() {
    if (!product?.passportId || !state.result) return
    setSaveMsg(null)
    try {
      await saveAssessment(product.passportId, state.mode, { ...state, image: null })
      const top = state.result.possibleCauses.slice(0, 3).map((c) => c.cause).join('; ')
      await createServiceRecord({
        product_id: product.passportId, record_type: 'suspected_fault', service_date: new Date().toLocaleDateString('en-CA'),
        reported_problem: `${state.description.trim()}${top ? `\nPossible causes (${state.mode === 'live' ? 'AI suggestion' : 'demo fixture'}, unconfirmed): ${top}` : ''}`.slice(0, 2000),
        repair_performed: null, components_replaced: [], cost: null, currency: 'GBP', provider_name: null,
      })
      update({ savedToPassport: true })
      setSaveMsg('Saved to the passport as a suspected fault (not a completed repair).')
    } catch (e) {
      setSaveMsg(`Could not save: ${(e as Error).message}`)
    }
  }

  const unavailable = error && ['ai_unconfigured', 'not_deployed', 'ai_auth', 'network'].includes(error.code)
  const steps = [['describe', 'Describe'], ['questions', 'Follow-up questions'], ['results', 'Possible causes']] as const
  const stepIndex = steps.findIndex(([k]) => k === state.step)

  return (
    <div className="stack-lg">
      <div className="page-head">
        <div>
          <span className="eyebrow">02 · Understand a problem</span>
          <h1>What's going wrong with your {product.brand} {product.model}?</h1>
          <p>A guided investigation: describe the symptom, answer a few targeted questions, and get an ordered list of possible causes linked to the component diagram. It never confirms a diagnosis.</p>
        </div>
        {state.step !== 'describe' && <button className="btn secondary" onClick={() => { reset(); setShowRequest(false); setError(null) }}>Start a new assessment</button>}
      </div>

      <ol className="wizard-steps" aria-label="Assessment progress">
        {steps.map(([k, label], i) => (
          <li key={k} aria-current={i === stepIndex ? 'step' : undefined} className={i < stepIndex ? 'done' : ''}>{i + 1}. {label}</li>
        ))}
      </ol>

      {!catalog && (
        <Notice tone="warn" title="Detailed component information unavailable for this model.">
          The assessment will name component types in general terms and cannot highlight a diagram.
        </Notice>
      )}

      {state.step === 'describe' && (
        <div className="result-layout">
          <div className="card stack">
            <label className="field">
              <span>Describe the problem</span>
              <textarea className="textarea" value={state.description} onChange={(e) => update({ description: e.target.value })} maxLength={2000}
                placeholder="e.g. My washing machine completes its cycle, but water remains inside." />
            </label>
            <div className="grid-2">
              <label className="field">
                <span>Error code <span className="hint">(optional)</span></span>
                <input className="input mono" value={state.errorCode} onChange={(e) => update({ errorCode: e.target.value })} maxLength={40} placeholder="As shown on the display" />
              </label>
              <label className="field">
                <span>Photo of the affected area <span className="hint">(optional, max 4 MB)</span></span>
                <input className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={onImage} />
              </label>
            </div>
            {state.image && (
              <div className="row" style={{ alignItems: 'flex-start' }}>
                <img src={state.image} alt="Your uploaded photo" style={{ width: 96, height: 96, objectFit: 'cover', borderRadius: 10, border: '1px solid var(--line)' }} />
                <div className="stack" style={{ gap: 6, flex: 1 }}>
                  <label className="check">
                    <input type="checkbox" checked={state.imageConsent} onChange={(e) => update({ imageConsent: e.target.checked })} />
                    <span>Send this photo to the AI service for this assessment. It is not stored by RepairPassport.</span>
                  </label>
                  <button className="btn ghost small" onClick={() => update({ image: null, imageConsent: false })}>Remove photo</button>
                </div>
              </div>
            )}
            <label className="field">
              <span>Other observations <span className="hint">(optional: noises, smells, when it started)</span></span>
              <textarea className="textarea" style={{ minHeight: 80 }} value={state.observations} onChange={(e) => update({ observations: e.target.value })} maxLength={2000} />
            </label>
            {error && !unavailable && <ErrorBox message={error.message} onRetry={error.code === 'validation' ? undefined : startLive} />}
            {unavailable && (
              <Notice tone="warn" title="Live AI assessment is unavailable"
                action={isWasher ? (
                  <div className="row">
                    <button className="btn secondary small" onClick={startLive}>Retry live</button>
                    {(suggestedScenario ? [suggestedScenario] : demoScenarios()).map((s) => (
                      <button key={s.id} className="btn small" onClick={() => startDemo(s.id)}>Run labelled demo: {s.title.toLowerCase()}</button>
                    ))}
                  </div>
                ) : <button className="btn secondary small" onClick={startLive}>Retry live</button>}>
                {error!.message} {isWasher ? 'You can explicitly switch to a prepared demo scenario. It is a rule-based fixture, not AI.' : 'Demo scenarios exist for washing machines only.'}
              </Notice>
            )}
            <div className="row">
              <button className="btn signal" onClick={startLive} disabled={busy}>{busy ? <Spinner label="Analysing" /> : null} Start live AI assessment</button>
              <span className="small muted">Your description and product details are sent to the RepairPassport server, which asks the AI service.</span>
            </div>
          </div>

          <aside className="stack">
            <div className="card stack">
              <div className="row-between"><h3>Demonstration scenarios</h3><Badge tone="demo">Fixtures</Badge></div>
              <p className="small muted">Prepared, rule-based walkthroughs for washing machines. They are labelled as demos everywhere and are never presented as AI results.</p>
              {isWasher ? demoScenarios().map((s) => (
                <button key={s.id} className="btn secondary block" style={{ justifyContent: 'space-between' }} onClick={() => startDemo(s.id, true)}>
                  <span>{s.title}</span><span className="small muted">Run demo →</span>
                </button>
              )) : <p className="small muted">Not available for this product category.</p>}
            </div>
          </aside>
        </div>
      )}

      {state.step === 'questions' && (
        <div className="result-layout">
          <div className="card stack">
            <div className="row-between">
              <h2>A few questions to narrow it down</h2>
              <ModeBadge mode={state.mode} model={state.model} />
            </div>
            <div className="stack small">
              <span className="eyebrow">Your description</span>
              <p>{state.description}</p>
            </div>
            {state.symptoms.length > 0 && (
              <div className="stack small">
                <span className="eyebrow">Symptoms identified</span>
                <div className="chips">{state.symptoms.map((s) => <Badge key={s} tone="neutral" plain>{s}</Badge>)}</div>
              </div>
            )}
            {state.questions.map((q, qi) => (
              <fieldset key={q.id} className="question" style={{ margin: 0 }}>
                <legend className="sr-only">{q.question}</legend>
                <strong>{qi + 1}. {q.question}</strong>
                <p className="why">{q.why}</p>
                <div className="chips" role="group" aria-label={q.question}>
                  {q.options.map((o) => (
                    <button key={o} type="button" className="chip" aria-pressed={state.answers[q.id] === o}
                      onClick={() => update({ answers: { ...state.answers, [q.id]: o } })}>{o}</button>
                  ))}
                </div>
                {state.mode === 'live' && (
                  <input className="input small" style={{ marginTop: 8 }} placeholder="Or type your own answer" value={otherText[q.id] ?? ''} maxLength={300}
                    onChange={(e) => { setOtherText({ ...otherText, [q.id]: e.target.value }); update({ answers: { ...state.answers, [q.id]: e.target.value } }) }} />
                )}
              </fieldset>
            ))}
            {state.questionNotes.map((n) => <p key={n} className="small muted">{n}</p>)}
            {error && <ErrorBox message={error.message} onRetry={finish} />}
            <div className="row">
              <button className="btn signal" onClick={finish} disabled={busy}>{busy ? <Spinner label="Assessing" /> : null} See possible causes</button>
              <button className="btn ghost" onClick={() => update({ step: 'describe' })}>Back</button>
              <span className="small muted">{Object.keys(state.answers).length} of {state.questions.length} answered. Unanswered questions are treated as unknown.</span>
            </div>
          </div>
          {catalog && <div className="mini-bench"><WasherDiagram catalog={catalog} /></div>}
        </div>
      )}

      {state.step === 'results' && state.result && (
        <>
          {state.mode === 'demo' && <Notice tone="demo" title="Demonstration fixture">This result comes from a prepared, rule-based scenario. It is not a live AI assessment and not a diagnosis.</Notice>}
          <div className="result-layout">
            <div className="stack">
              <div className="card stack">
                <div className="row-between">
                  <h2>Possible causes</h2>
                  <ModeBadge mode={state.mode} model={state.model} />
                </div>
                <p>{state.result.summary}</p>
                <p className="small muted">Ordered from most to least consistent with what you reported. No confidence figures are given because none can be measured without an inspection.</p>
              </div>

              {state.result.possibleCauses.length === 0 && <Empty title="No causes could be suggested">Add more detail to your description and try again.</Empty>}
              {state.result.possibleCauses.map((c, i) => {
                const active = state.activeCause === i
                return (
                  <article key={i} className={`cause ${active ? 'is-active' : ''}`}>
                    <button className="cause-head" onClick={() => update({ activeCause: active ? null : i })} aria-expanded={active}>
                      <span className="cause-rank">{i + 1}</span>
                      <span className="stack" style={{ gap: 6, flex: 1 }}>
                        <strong>{c.cause}</strong>
                        <span className="row" style={{ gap: 6 }}>
                          <Badge tone={STATUS_TONE[c.status]} plain>{STATUS_LABEL[c.status]}</Badge>
                          <Badge tone="neutral" plain>{c.componentName}</Badge>
                          <Badge tone={c.professionalInspection === 'required' ? 'danger' : 'neutral'} plain>{INSPECTION_LABEL[c.professionalInspection]}</Badge>
                        </span>
                      </span>
                      <span aria-hidden="true">{active ? '−' : '+'}</span>
                    </button>
                    {active && (
                      <div className="cause-body fade-in">
                        <div><h4>Why this component might be responsible</h4><p>{c.explanation}</p></div>
                        <div className="grid-2">
                          <div><h4>Supporting symptoms</h4><ul className="small">{c.supportingSymptoms.map((s) => <li key={s}>{s}</li>)}</ul></div>
                          <div><h4>Information still needed</h4><ul className="small">{c.additionalInfoNeeded.map((s) => <li key={s}>{s}</li>)}</ul></div>
                        </div>
                        <div><h4>Recommended next step</h4><p>{c.recommendedNextStep}</p></div>
                        <p className="small muted">{c.replacementNote}</p>
                        {c.componentId && catalog && (
                          <button className="btn secondary small" style={{ width: 'fit-content' }} onClick={() => navigate(`/explore?component=${c.componentId}`)}>Show {c.componentName.toLowerCase()} in the explorer →</button>
                        )}
                      </div>
                    )}
                  </article>
                )
              })}

              <div className="card stack">
                <h3>Safe preliminary checks</h3>
                <ul className="stack" style={{ gap: 8 }}>
                  {state.result.safeChecks.map((s) => <li key={s.check}><strong>{s.check}</strong><br /><span className="small muted">{s.why} · Reference: {s.reference}</span></li>)}
                </ul>
                <Notice tone="warn" title="Safety">{state.result.safetyNotice}</Notice>
              </div>
              <div className="grid-2">
                <div className="card stack"><h3>Information still missing</h3><ul className="small">{state.result.informationGaps.map((s) => <li key={s}>{s}</li>)}</ul></div>
                <div className="card stack"><h3>Limitations</h3><ul className="small">{state.result.limitations.map((s) => <li key={s}>{s}</li>)}</ul></div>
              </div>

              <div className="card stack">
                <div className="row">
                  <button className="btn signal" onClick={() => setShowRequest(true)}>Prepare Repair Request</button>
                  <Link className="btn" to="/repair">Find repair help</Link>
                  {product.passportId
                    ? <button className="btn secondary" onClick={saveToPassport} disabled={state.savedToPassport}>{state.savedToPassport ? 'Saved to passport' : 'Save as suspected fault'}</button>
                    : <span className="small muted">Save this product to a passport to keep the assessment.</span>}
                </div>
                {saveMsg && <p className="small" role="status">{saveMsg}</p>}
              </div>
              {showRequest && <RepairRequestPanel onClose={() => setShowRequest(false)} />}
            </div>
            {catalog && (
              <div className="mini-bench">
                <WasherDiagram
                  catalog={catalog}
                  selectedId={state.activeCause !== null ? state.result.possibleCauses[state.activeCause]?.componentId : null}
                  diagnosedIds={state.result.possibleCauses.map((c) => c.componentId).filter((x): x is string => Boolean(x))}
                  onSelect={(id) => {
                    const idx = state.result!.possibleCauses.findIndex((c) => c.componentId === id)
                    if (idx >= 0) update({ activeCause: idx })
                    else navigate(`/explore?component=${id}`)
                  }}
                />
                <p className="small" style={{ color: '#93a5c6', padding: '0 6px 6px' }}>Yellow: flagged by this assessment. Orange: the cause you have open.</p>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}

function RepairRequestPanel({ onClose }: { onClose: () => void }) {
  const { product } = useProduct()
  const { state } = useAssessment()
  const [copied, setCopied] = useState(false)
  const req = useMemo(() => buildRepairRequest(product!, state), [product, state])
  const text = useMemo(() => repairRequestText(req), [req])
  const file = `repair-request-${product!.brand}-${product!.model}`.replace(/[^a-z0-9-]+/gi, '-').toLowerCase()
  return (
    <section className="card stack fade-in" aria-labelledby="rr-h">
      <div className="row-between">
        <h2 id="rr-h">Repair request</h2>
        <button className="btn ghost small" onClick={onClose}>Close</button>
      </div>
      <p className="small muted">Owner-provided details are kept separate from {state.mode === 'live' ? 'AI-generated' : 'demo'} suggestions. Nothing is sent to any repair shop; copy or download it and share it yourself.</p>
      <pre className="request-preview" tabIndex={0}>{text}</pre>
      <div className="row">
        <button className="btn" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Copied' : 'Copy text'}</button>
        <button className="btn secondary" onClick={() => download(`${file}.txt`, text)}>Download .txt</button>
        <button className="btn secondary" onClick={() => download(`${file}.json`, JSON.stringify(req, null, 2), 'application/json')}>Download .json</button>
      </div>
    </section>
  )
}
