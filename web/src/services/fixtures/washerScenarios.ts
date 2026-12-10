// DEMONSTRATION FIXTURES. These are rule-based scenarios, not AI output.
// The UI labels every result produced from this file as a demo fixture.
// Causes are re-ordered by simple answer rules; no confidence numbers are used.
import type {
  AssessmentResult, FollowUpQuestion, PossibleCause, QuestionsResult,
} from '@shared/assessment-types.ts'

type Answers = Record<string, string>

interface FixtureCause extends Omit<PossibleCause, 'status' | 'professionalInspection'> {
  base: number
  /** Adds weight when an answer matches. Higher total = listed earlier. */
  rules: { q: string; includes: string; weight: number }[]
  status: (a: Answers) => PossibleCause['status']
  professionalInspection: PossibleCause['professionalInspection']
}

export interface Scenario {
  id: 'no_drain' | 'no_spin' | 'vibration'
  title: string
  example: string
  keywords: RegExp
  symptoms: string[]
  questions: FollowUpQuestion[]
  causes: FixtureCause[]
  safeChecks: AssessmentResult['safeChecks']
  informationGaps: string[]
}

const NOT_SURE = 'Not sure'
const said = (a: Answers, q: string, s: string) => (a[q] ?? '').toLowerCase().includes(s.toLowerCase())
const REPLACE = 'Replacement may be necessary if confirmed by inspection. Confirm the exact part number for your model before ordering anything.'
const SAFETY = 'Switch the machine off and unplug it before any check. Do not open the cabinet, touch wiring, or try to bypass the door lock. Water inside may be hot. If you notice a burning smell, smoke or a tripping RCD, stop using the machine and contact a qualified technician.'

export const SCENARIOS: Scenario[] = [
  {
    id: 'no_drain',
    title: 'Does not drain',
    example: 'My washing machine completes its cycle, but water remains inside.',
    keywords: /drain|water (remains|left|stays|still)|standing water|won'?t empty|not empty|full of water/i,
    symptoms: ['Water remains in the drum after the programme', 'Possible failure to reach the spin stage'],
    questions: [
      { id: 'q1', question: 'When the machine should be draining, what do you hear?', why: 'A hum with no water moving suggests a blockage at the pump; silence points elsewhere.', options: ['Humming, but water does not move', 'No pump sound at all', 'Pump sounds normal', NOT_SURE] },
      { id: 'q2', question: 'With the machine unplugged, is the drain hose behind it kinked, crushed or pushed far down the standpipe?', why: 'A restricted hose is a common, easily fixed cause.', options: ['Hose looks kinked or crushed', 'Hose looks fine', "Haven't checked"] },
      { id: 'q3', question: 'When was the pump filter (behind the small flap at the bottom front) last cleaned?', why: 'Lint, coins and hair grips collect here and block draining.', options: ['Never or I do not know', 'Within the last few months', 'I just cleaned it and it was blocked', 'I just cleaned it and it was clear'] },
      { id: 'q4', question: 'Do other sinks or drains nearby empty slowly?', why: 'A household drain blockage can stop the machine draining even when it is healthy.', options: ['Yes', 'No', NOT_SURE] },
    ],
    causes: [
      {
        cause: 'Blocked drain pump filter', componentId: 'drain_pump', componentName: 'Drain pump and filter', base: 3,
        explanation: 'Debris caught in the filter is one of the most commonly reported reasons for water staying in the drum. The pump may hum because it cannot move water past the blockage.',
        supportingSymptoms: ['Water left in the drum', 'Humming during the drain stage'],
        additionalInfoNeeded: ['Whether debris was found in the filter'],
        recommendedNextStep: 'Unplug the machine, let the water cool, and clean the pump filter following your user manual. Have towels and a shallow tray ready.',
        replacementNote: 'Cleaning is usually enough. Replacement is rarely needed for a filter alone.',
        rules: [{ q: 'q3', includes: 'never', weight: 2 }, { q: 'q3', includes: 'was blocked', weight: 4 }, { q: 'q1', includes: 'humming', weight: 1 }, { q: 'q3', includes: 'was clear', weight: -5 }],
        status: (a) => (said(a, 'q3', 'was clear') ? 'insufficient_information' : 'possible_cause'),
        professionalInspection: 'optional',
      },
      {
        cause: 'Kinked drain hose or blocked household drain', componentId: 'drain_hose', componentName: 'Drain hose', base: 2,
        explanation: 'If the hose is squashed when the machine is pushed back, or the standpipe or sink trap is blocked, the pump cannot push water out.',
        supportingSymptoms: ['Water left in the drum', 'Slow draining elsewhere in the home'],
        additionalInfoNeeded: ['Hose routing behind the machine', 'Whether the household drain flows freely'],
        recommendedNextStep: 'With the machine unplugged, ease it forward and check the hose is not kinked or crushed. If other drains are slow, the household drain may need clearing by a plumber.',
        replacementNote: 'A damaged hose may need replacing if it is split or crushed. Confirm the fitting for your model.',
        rules: [{ q: 'q2', includes: 'kinked', weight: 5 }, { q: 'q4', includes: 'yes', weight: 4 }, { q: 'q2', includes: 'looks fine', weight: -2 }],
        status: (a) => (said(a, 'q2', 'kinked') || said(a, 'q4', 'yes') ? 'possible_cause' : 'needs_inspection'),
        professionalInspection: 'optional',
      },
      {
        cause: 'Jammed or failed drain pump', componentId: 'drain_pump', componentName: 'Drain pump and filter', base: 1,
        explanation: 'If the filter is clear but the pump only hums or stays silent, something may be jammed in the impeller or the pump motor may have failed.',
        supportingSymptoms: ['Filter clear but water remains', 'Humming or no pump sound'],
        additionalInfoNeeded: ['Pump sound after the filter is cleaned', 'Any error shown on the display'],
        recommendedNextStep: 'Arrange an inspection by a repair technician. The pump is reached by opening the machine, which owners should not do.',
        replacementNote: REPLACE,
        rules: [{ q: 'q3', includes: 'was clear', weight: 4 }, { q: 'q1', includes: 'humming', weight: 2 }, { q: 'q1', includes: 'no pump sound', weight: 2 }],
        status: () => 'needs_inspection',
        professionalInspection: 'required',
      },
      {
        cause: 'Drain not being triggered (level sensor or control module)', componentId: 'level_sensor', componentName: 'Water level (pressure) sensor', base: 0,
        explanation: 'If the pump never runs, the machine may not be detecting the water level correctly or may not be commanding a drain. This needs electrical diagnosis.',
        supportingSymptoms: ['No pump sound at all'],
        additionalInfoNeeded: ['Error code on the display', 'Whether the pump runs on a separate drain/spin programme'],
        recommendedNextStep: 'Note any error code and have a technician diagnose it. Do not test electrical parts yourself.',
        replacementNote: REPLACE,
        rules: [{ q: 'q1', includes: 'no pump sound', weight: 3 }, { q: 'q3', includes: 'was clear', weight: 1 }],
        status: () => 'insufficient_information',
        professionalInspection: 'required',
      },
    ],
    safeChecks: [
      { check: 'Check the drain hose behind the machine for kinks with the machine unplugged.', why: 'A crushed hose stops water leaving.', reference: 'General safe-practice guidance' },
      { check: 'Clean the pump filter as described in your user manual, with the machine unplugged and towels ready.', why: 'A blocked filter is a frequent cause of water left in the drum.', reference: 'User manual: drain pump cleaning instructions' },
      { check: 'Run water in a nearby sink to see whether the household drain flows freely.', why: 'Rules out a blockage outside the machine.', reference: 'General safe-practice guidance' },
    ],
    informationGaps: ['Any error code shown on the display', 'What was found in the pump filter'],
  },
  {
    id: 'no_spin',
    title: 'Drum does not spin',
    example: 'The drum will not spin at the end of the wash and clothes come out soaking wet.',
    keywords: /spin|drum (does|doesn'?t|won'?t|not)|not (turn|rotat)|soaking|wet clothes/i,
    symptoms: ['Drum does not reach spin speed', 'Laundry left very wet'],
    questions: [
      { id: 'q1', question: 'Does the drum turn slowly during the washing part of the programme?', why: 'Separates a spin-only problem from the drum not turning at all.', options: ['Yes, it tumbles but will not spin fast', 'No, the drum never turns', NOT_SURE] },
      { id: 'q2', question: 'Is there water left in the drum when it should be spinning?', why: 'The machine will not spin while water remains.', options: ['Yes, water remains', 'No, it has drained', NOT_SURE] },
      { id: 'q3', question: 'What was in the load?', why: 'A single heavy item can stop the machine spinning to protect itself.', options: ['A single heavy item (bath mat, duvet, jeans)', 'A normal mixed load', 'A very small load'] },
      { id: 'q4', question: 'With the machine unplugged and the door open, how does the drum feel when you turn it by hand?', why: 'Reveals a slipped belt or worn bearings without opening the machine.', options: ['Turns with slight resistance', 'Turns completely freely, very loose', 'Stiff, grinding or rumbling', "Haven't checked"] },
      { id: 'q5', question: 'When the drum should turn, do you hear the motor?', why: 'A running motor with a still drum suggests the drive belt.', options: ['Motor sound but the drum does not move', 'No sound', NOT_SURE] },
    ],
    causes: [
      {
        cause: 'Unbalanced load preventing spin', componentId: 'drum', componentName: 'Drum and outer tub', base: 2,
        explanation: 'Machines detect an unbalanced load and limit or skip the spin to protect the suspension and bearings. Single heavy items and very small loads are typical triggers.',
        supportingSymptoms: ['Drum tumbles but will not spin fast'],
        additionalInfoNeeded: ['Does it spin with a normal mixed load?'],
        recommendedNextStep: 'Redistribute the load or add a few similar items, then run a rinse and spin programme.',
        replacementNote: 'No parts are involved if this is the cause.',
        rules: [{ q: 'q3', includes: 'single heavy', weight: 4 }, { q: 'q3', includes: 'very small', weight: 3 }, { q: 'q1', includes: 'tumbles', weight: 1 }, { q: 'q1', includes: 'never turns', weight: -4 }],
        status: (a) => (said(a, 'q3', 'normal') ? 'insufficient_information' : 'possible_cause'),
        professionalInspection: 'optional',
      },
      {
        cause: 'Water not draining, so the machine will not spin', componentId: 'drain_pump', componentName: 'Drain pump and filter', base: 1,
        explanation: 'If water is still in the drum, the machine holds off the spin. The underlying problem is then a drainage fault.',
        supportingSymptoms: ['Water left in the drum'],
        additionalInfoNeeded: ['Pump sound during drain'],
        recommendedNextStep: 'Treat this as a drainage problem: check the hose and clean the pump filter as described in your manual.',
        replacementNote: REPLACE,
        rules: [{ q: 'q2', includes: 'water remains', weight: 6 }, { q: 'q2', includes: 'drained', weight: -4 }],
        status: (a) => (said(a, 'q2', 'water remains') ? 'possible_cause' : 'insufficient_information'),
        professionalInspection: 'recommended',
      },
      {
        cause: 'Drive belt slipped off or worn', componentId: 'drive_belt', componentName: 'Drive belt', base: 1,
        explanation: 'If the motor runs but the drum does not move, and the drum turns very freely by hand, the belt may have come off the pulley or worn out.',
        supportingSymptoms: ['Motor sound with a still drum', 'Drum turns very freely by hand'],
        additionalInfoNeeded: ['Confirmation by a technician with the back panel removed'],
        recommendedNextStep: 'Book an inspection. Refitting or replacing a belt means opening the machine.',
        replacementNote: REPLACE,
        rules: [{ q: 'q5', includes: 'motor sound', weight: 4 }, { q: 'q4', includes: 'freely', weight: 4 }, { q: 'q1', includes: 'never turns', weight: 2 }],
        status: (a) => (said(a, 'q5', 'motor sound') && said(a, 'q4', 'freely') ? 'possible_cause' : 'needs_inspection'),
        professionalInspection: 'required',
      },
      {
        cause: 'Motor or motor control fault', componentId: 'motor', componentName: 'Drive motor', base: 0,
        explanation: 'If the drum never turns and there is no motor sound, the motor, its brushes (on brushed motors) or the control circuit may be at fault.',
        supportingSymptoms: ['Drum never turns', 'No motor sound'],
        additionalInfoNeeded: ['Error code on the display', 'Whether other functions (fill, drain) work'],
        recommendedNextStep: 'Have a qualified technician diagnose it. Motor testing involves mains electricity.',
        replacementNote: REPLACE,
        rules: [{ q: 'q1', includes: 'never turns', weight: 3 }, { q: 'q5', includes: 'no sound', weight: 4 }],
        status: () => 'needs_inspection',
        professionalInspection: 'required',
      },
      {
        cause: 'Worn drum bearings', componentId: 'bearings', componentName: 'Drum bearings and seal', base: -1,
        explanation: 'Stiff or grinding rotation by hand suggests the bearings may be worn. Machines may also limit spin when the drum does not turn smoothly.',
        supportingSymptoms: ['Grinding or rumbling when turned by hand'],
        additionalInfoNeeded: ['Noise during spin', 'Drum play when lifted'],
        recommendedNextStep: 'Arrange an inspection. Bearing replacement is a major repair, so get a quote before deciding.',
        replacementNote: REPLACE,
        rules: [{ q: 'q4', includes: 'stiff', weight: 6 }],
        status: (a) => (said(a, 'q4', 'stiff') ? 'needs_inspection' : 'insufficient_information'),
        professionalInspection: 'required',
      },
    ],
    safeChecks: [
      { check: 'Redistribute the load (or add similar items) and run a rinse and spin programme.', why: 'Rules out an unbalanced load.', reference: 'User manual: loading and spin guidance' },
      { check: 'Look through the door to see if water remains when the spin should start.', why: 'A drainage fault blocks spinning.', reference: 'General safe-practice guidance' },
      { check: 'With the machine unplugged, turn the drum gently by hand and note how it feels and sounds.', why: 'Helps a technician narrow down belt versus bearing problems.', reference: 'General safe-practice guidance' },
    ],
    informationGaps: ['Any error code on the display', 'Whether the problem happens with every load'],
  },
  {
    id: 'vibration',
    title: 'Vibrates excessively',
    example: 'The machine shakes violently and moves across the floor when it spins.',
    keywords: /vibrat|shak|walk(s|ing)|moves? across|bang|thump|jump|rock/i,
    symptoms: ['Strong vibration during spin', 'Machine may move on the floor'],
    questions: [
      { id: 'q1', question: 'Was the machine recently installed or moved?', why: 'Transport bolts and levelling are the usual culprits after installation.', options: ['Yes, recently installed or moved', 'No', NOT_SURE] },
      { id: 'q2', question: 'If it was newly installed, were the transport (transit) bolts removed from the back?', why: 'Bolts left in lock the tub and cause violent shaking.', options: ['Yes, they were removed', 'No, or I do not know', 'Not newly installed'] },
      { id: 'q3', question: 'With the machine unplugged, does it rock when you press down on opposite corners?', why: 'Uneven feet or an uneven floor let the cabinet rock.', options: ['Yes, it rocks', 'No, it is firm', "Haven't checked"] },
      { id: 'q4', question: 'When does the vibration happen?', why: 'Load-related vibration differs from wear in the suspension or bearings.', options: ['Only with certain loads (e.g. one heavy item)', 'On every spin, whatever the load', 'With a loud rumbling or roaring noise'] },
      { id: 'q5', question: 'With the machine unplugged and empty, press the top of the drum down through the door and let go. What happens?', why: 'A healthy suspension settles quickly; worn dampers let it bounce.', options: ['It bounces several times', 'It settles straight away', "Haven't checked"] },
    ],
    causes: [
      {
        cause: 'Transport bolts not removed', componentId: 'suspension', componentName: 'Suspension (dampers and springs)', base: 0,
        explanation: 'Transport bolts lock the tub for shipping. If they are left in, the suspension cannot work and the machine shakes violently from the first spin.',
        supportingSymptoms: ['Recently installed', 'Violent vibration from the first use'],
        additionalInfoNeeded: ['Whether bolts are visible in the rear panel'],
        recommendedNextStep: 'Check the back of the machine against the installation section of your user manual and remove the bolts as it describes, or ask the installer.',
        replacementNote: 'No parts are involved if this is the cause.',
        rules: [{ q: 'q2', includes: 'do not know', weight: 8 }, { q: 'q1', includes: 'recently', weight: 2 }, { q: 'q2', includes: 'not newly', weight: -6 }, { q: 'q2', includes: 'were removed', weight: -6 }],
        status: (a) => (said(a, 'q2', 'do not know') ? 'possible_cause' : 'insufficient_information'),
        professionalInspection: 'optional',
      },
      {
        cause: 'Machine not level or uneven floor', componentId: null, componentName: 'Machine feet and installation', base: 2,
        explanation: 'If the cabinet rocks on its feet, spin forces are amplified into strong vibration and walking.',
        supportingSymptoms: ['Machine rocks on opposite corners', 'Machine moves across the floor'],
        additionalInfoNeeded: ['Floor type (suspended wooden floors amplify vibration)'],
        recommendedNextStep: 'Adjust the feet and lock nuts as described in your user manual until the machine is level and firm.',
        replacementNote: 'No parts are involved if this is the cause.',
        rules: [{ q: 'q3', includes: 'rocks', weight: 6 }, { q: 'q1', includes: 'recently', weight: 1 }, { q: 'q3', includes: 'firm', weight: -3 }],
        status: (a) => (said(a, 'q3', 'rocks') ? 'possible_cause' : 'insufficient_information'),
        professionalInspection: 'optional',
      },
      {
        cause: 'Unbalanced load', componentId: 'drum', componentName: 'Drum and outer tub', base: 1,
        explanation: 'A single heavy or water-absorbing item can bunch on one side of the drum, causing strong vibration even in a healthy machine.',
        supportingSymptoms: ['Vibration only with certain loads'],
        additionalInfoNeeded: ['Does it happen with mixed loads?'],
        recommendedNextStep: 'Wash heavy items with a few others to balance the drum.',
        replacementNote: 'No parts are involved if this is the cause.',
        rules: [{ q: 'q4', includes: 'certain loads', weight: 5 }, { q: 'q4', includes: 'every spin', weight: -2 }],
        status: (a) => (said(a, 'q4', 'certain loads') ? 'possible_cause' : 'insufficient_information'),
        professionalInspection: 'optional',
      },
      {
        cause: 'Worn suspension dampers or springs', componentId: 'suspension', componentName: 'Suspension (dampers and springs)', base: 1,
        explanation: 'If the drum bounces after being pushed down and the vibration happens on every spin, the dampers may no longer be absorbing movement.',
        supportingSymptoms: ['Vibration on every spin', 'Drum bounces several times'],
        additionalInfoNeeded: ['Technician inspection of damper resistance and spring condition'],
        recommendedNextStep: 'Arrange an inspection. Damper replacement means opening the machine.',
        replacementNote: REPLACE,
        rules: [{ q: 'q5', includes: 'bounces', weight: 5 }, { q: 'q4', includes: 'every spin', weight: 3 }],
        status: (a) => (said(a, 'q5', 'bounces') ? 'needs_inspection' : 'insufficient_information'),
        professionalInspection: 'required',
      },
      {
        cause: 'Worn drum bearings', componentId: 'bearings', componentName: 'Drum bearings and seal', base: 0,
        explanation: 'A loud rumbling or roaring that rises with spin speed, together with vibration, is commonly reported with worn bearings.',
        supportingSymptoms: ['Rumbling or roaring during spin'],
        additionalInfoNeeded: ['Drum play when lifted', 'Age of the machine'],
        recommendedNextStep: 'Arrange an inspection and get a quote. Bearing replacement is a major repair.',
        replacementNote: REPLACE,
        rules: [{ q: 'q4', includes: 'rumbling', weight: 6 }],
        status: (a) => (said(a, 'q4', 'rumbling') ? 'needs_inspection' : 'insufficient_information'),
        professionalInspection: 'required',
      },
      {
        cause: 'Loose counterweight', componentId: 'counterweight', componentName: 'Counterweights', base: -1,
        explanation: 'A loose counterweight can cause banging during spin. It is less common than the causes above.',
        supportingSymptoms: ['Banging on every spin'],
        additionalInfoNeeded: ['Technician inspection of the counterweight fixings'],
        recommendedNextStep: 'Mention any banging noise when booking an inspection.',
        replacementNote: REPLACE,
        rules: [{ q: 'q4', includes: 'every spin', weight: 2 }],
        status: () => 'insufficient_information',
        professionalInspection: 'required',
      },
    ],
    safeChecks: [
      { check: 'Check the machine is level and firm on all four feet (unplugged).', why: 'Rocking amplifies vibration.', reference: 'User manual: installation and levelling' },
      { check: 'If newly installed, check the rear panel for transport bolts against your installation instructions.', why: 'Left-in bolts cause violent vibration.', reference: 'User manual: installation' },
      { check: 'Run a mixed load instead of a single heavy item.', why: 'Rules out load imbalance.', reference: 'User manual: loading guidance' },
    ],
    informationGaps: ['Age of the machine', 'Floor type under the machine'],
  },
]

export function matchScenario(description: string): Scenario | null {
  return SCENARIOS.find((s) => s.keywords.test(description)) ?? null
}

export function fixtureQuestions(s: Scenario): QuestionsResult {
  return {
    symptoms: s.symptoms,
    questions: s.questions,
    notes: ['Demonstration scenario: these questions are prepared fixtures, not generated by AI.'],
  }
}

export function fixtureAssessment(s: Scenario, answers: Answers, hasCatalog: boolean): AssessmentResult {
  const scored = s.causes
    .map((c, i) => ({ c, i, score: c.base + c.rules.reduce((n, r) => n + (said(answers, r.q, r.includes) ? r.weight : 0), 0) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
  const possibleCauses: PossibleCause[] = scored.map(({ c }) => ({
    cause: c.cause,
    componentId: hasCatalog ? c.componentId : null,
    componentName: c.componentName,
    explanation: c.explanation,
    supportingSymptoms: c.supportingSymptoms,
    additionalInfoNeeded: c.additionalInfoNeeded,
    recommendedNextStep: c.recommendedNextStep,
    status: c.status(answers),
    professionalInspection: c.professionalInspection,
    replacementNote: c.replacementNote,
  }))
  return {
    summary: `Demonstration assessment for "${s.title.toLowerCase()}". Causes are ordered by how well they match your answers. This is a prepared scenario, not a diagnosis.`,
    possibleCauses,
    safeChecks: s.safeChecks,
    informationGaps: s.informationGaps,
    limitations: [
      'Demo fixture: rule-based scenario, not a live AI assessment.',
      'Based only on your answers; no one has inspected the machine.',
      hasCatalog ? 'Component positions in the diagram are schematic.' : 'Component-level detail is unavailable for this model, so components are named generically.',
    ],
    safetyNotice: SAFETY,
  }
}
