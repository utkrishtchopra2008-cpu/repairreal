import type { KeyboardEvent, ReactNode } from 'react'
import type { CatalogModel } from '../services/catalogService'

/**
 * Schematic cutaway of a front-loading washing machine. Every catalog
 * component is a focusable hotspot. Positions are illustrative, which the
 * explorer states next to the diagram.
 */

type Box = [number, number, number, number]
interface PartDef { box: Box; marker: [number, number]; draw: ReactNode }

const tub = { cx: 300, cy: 350, r: 200 }
const drumR = 162

function perforations() {
  const dots: ReactNode[] = []
  for (let ring = 40; ring <= 140; ring += 25) {
    const n = Math.round((2 * Math.PI * ring) / 22)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring
      dots.push(<circle key={`${ring}-${i}`} cx={tub.cx + ring * Math.cos(a)} cy={tub.cy + ring * Math.sin(a)} r={1.6} className="perf" />)
    }
  }
  return dots
}

function lifter(angle: number) {
  const a = (angle * Math.PI) / 180
  const x = tub.cx + (drumR - 14) * Math.cos(a)
  const y = tub.cy + (drumR - 14) * Math.sin(a)
  return <rect x={x - 9} y={y - 18} width={18} height={36} rx={6} transform={`rotate(${angle + 90} ${x} ${y})`} className="shape" />
}

function zigzag(x0: number, x1: number, y: number, h: number, n: number) {
  const step = (x1 - x0) / n
  let d = `M ${x0} ${y}`
  for (let i = 1; i <= n; i++) d += ` L ${x0 + step * i - step / 2} ${y + (i % 2 ? h : -h)} L ${x0 + step * i} ${y}`
  return d
}

function spring(x0: number, y0: number, x1: number, y1: number, coils = 9) {
  const dx = x1 - x0, dy = y1 - y0
  const len = Math.hypot(dx, dy)
  const nx = -dy / len, ny = dx / len
  let d = `M ${x0} ${y0}`
  for (let i = 1; i < coils * 2; i++) {
    const t = i / (coils * 2)
    const s = i % 2 ? 7 : -7
    d += ` L ${x0 + dx * t + nx * s} ${y0 + dy * t + ny * s}`
  }
  return d + ` L ${x1} ${y1}`
}

const HIT = { stroke: 'transparent', strokeWidth: 18, fill: 'none' } as const

const PARTS: Record<string, PartDef> = {
  drum: {
    box: [90, 140, 420, 420],
    marker: [250, 225],
    draw: (
      <>
        <circle cx={tub.cx} cy={tub.cy} r={tub.r} className="shape tub" />
        <circle cx={tub.cx} cy={tub.cy} r={drumR} className="shape drum" />
        <g className="perfs">{perforations()}</g>
        {lifter(-90)}{lifter(30)}{lifter(150)}
      </>
    ),
  },
  door_seal: {
    box: [100, 150, 400, 400],
    marker: [457, 259],
    draw: (
      <>
        <circle cx={tub.cx} cy={tub.cy} r={181} className="shape seal" />
        <circle cx={tub.cx} cy={tub.cy} r={181} {...HIT} />
      </>
    ),
  },
  door_lock: {
    box: [455, 310, 80, 80],
    marker: [525, 330],
    draw: (
      <>
        <rect x={478} y={330} width={30} height={42} rx={5} className="shape" />
        <rect x={486} y={340} width={14} height={9} rx={2} className="detail" />
        <path d="M 478 351 L 466 351" className="shape line" />
      </>
    ),
  },
  counterweight: {
    box: [185, 105, 230, 60],
    marker: [410, 118],
    draw: (
      <>
        <rect x={200} y={114} width={200} height={34} rx={6} className="shape weight" />
        <path d="M 215 148 L 235 114 M 245 148 L 265 114 M 275 148 L 295 114 M 305 148 L 325 114 M 335 148 L 355 114 M 365 148 L 385 114" className="detail" />
      </>
    ),
  },
  suspension: {
    box: [50, 100, 500, 620],
    marker: [92, 150],
    draw: (
      <>
        <path d={spring(70, 112, 159, 209)} className="shape line" />
        <path d={spring(530, 112, 441, 209)} className="shape line" />
        <path d="M 159 491 L 136 590" className="shape rod" />
        <rect x={116} y={588} width={22} height={100} rx={6} transform="rotate(12 127 638)" className="shape" />
        <path d="M 441 491 L 464 590" className="shape rod" />
        <rect x={462} y={588} width={22} height={100} rx={6} transform="rotate(-12 473 638)" className="shape" />
        <path d={spring(70, 112, 159, 209)} {...HIT} />
        <path d={spring(530, 112, 441, 209)} {...HIT} />
      </>
    ),
  },
  bearings: {
    box: [255, 305, 90, 90],
    marker: [338, 312],
    draw: (
      <>
        <circle cx={tub.cx} cy={tub.cy} r={26} className="shape hub" />
        {Array.from({ length: 10 }, (_, i) => {
          const a = (i / 10) * Math.PI * 2
          return <circle key={i} cx={tub.cx + 17 * Math.cos(a)} cy={tub.cy + 17 * Math.sin(a)} r={3.4} className="detail ball" />
        })}
        <circle cx={tub.cx} cy={tub.cy} r={7} className="detail" />
      </>
    ),
  },
  drive_belt: {
    box: [190, 280, 230, 370],
    marker: [212, 470],
    draw: (
      <>
        <circle cx={tub.cx} cy={tub.cy} r={64} className="shape pulley" />
        <path d="M 238 365 L 233 628 M 362 370 L 257 628" className="shape belt" />
        <path d="M 238 365 L 233 628 M 362 370 L 257 628" {...HIT} />
      </>
    ),
  },
  motor: {
    box: [180, 590, 140, 90],
    marker: [312, 615],
    draw: (
      <>
        <rect x={192} y={603} width={106} height={58} rx={12} className="shape" />
        <path d="M 210 610 L 210 654 M 226 610 L 226 654 M 242 610 L 242 654 M 258 610 L 258 654 M 274 610 L 274 654" className="detail" />
        <circle cx={245} cy={631} r={11} className="shape pulley-sm" />
      </>
    ),
  },
  heater: {
    box: [215, 505, 170, 55],
    marker: [384, 528],
    draw: (
      <>
        <path d={zigzag(232, 368, 535, 7, 9)} className="shape heater" />
        <rect x={220} y={528} width={14} height={14} rx={3} className="detail" />
        <path d={zigzag(232, 368, 535, 7, 9)} {...HIT} />
      </>
    ),
  },
  level_sensor: {
    box: [455, 120, 100, 410],
    marker: [520, 128],
    draw: (
      <>
        <rect x={500} y={140} width={38} height={34} rx={17} className="shape" />
        <path d="M 519 174 C 519 300, 520 420, 452 498" className="shape tube" />
        <path d="M 519 174 C 519 300, 520 420, 452 498" {...HIT} />
      </>
    ),
  },
  inlet_valve: {
    box: [55, 30, 150, 80],
    marker: [74, 45],
    draw: (
      <>
        <rect x={92} y={52} width={56} height={30} rx={6} className="shape" />
        <circle cx={106} cy={67} r={8} className="detail" />
        <circle cx={134} cy={67} r={8} className="detail" />
        <path d="M 92 67 L 64 67" className="shape line" />
        <path d="M 148 67 L 190 67" className="shape tube" />
      </>
    ),
  },
  control_board: {
    box: [320, 28, 225, 80],
    marker: [528, 45],
    draw: (
      <>
        <rect x={340} y={44} width={180} height={46} rx={5} className="shape board" />
        <rect x={360} y={55} width={34} height={24} rx={2} className="detail" />
        <path d="M 405 58 L 500 58 M 405 67 L 480 67 M 405 76 L 495 76" className="detail" />
      </>
    ),
  },
  drain_pump: {
    box: [345, 560, 115, 120],
    marker: [445, 616],
    draw: (
      <>
        <path d="M 330 548 C 335 600, 360 620, 380 640" className="shape tube" />
        <circle cx={405} cy={652} r={28} className="shape" />
        <circle cx={405} cy={652} r={14} className="detail" />
        <path d="M 398 652 L 412 652 M 405 645 L 405 659" className="detail" />
      </>
    ),
  },
  drain_hose: {
    box: [425, 80, 135, 600],
    marker: [560, 410],
    draw: (
      <>
        <path d="M 433 652 C 470 652, 548 640, 548 560 L 548 140 C 548 110, 560 96, 575 96" className="shape hose" />
        <path d="M 433 652 C 470 652, 548 640, 548 560 L 548 140 C 548 110, 560 96, 575 96" {...HIT} />
      </>
    ),
  },
}

const ORDER = [
  'drum', 'drive_belt', 'door_seal', 'bearings', 'counterweight', 'suspension', 'motor', 'heater',
  'level_sensor', 'inlet_valve', 'control_board', 'drain_pump', 'drain_hose', 'door_lock',
]

function pad([x, y, w, h]: Box): Box {
  const p = Math.max(w, h) * 0.12
  return [x - p, y - p, w + 2 * p, h + 2 * p]
}

export function diagramHasPart(id: string) {
  return id in PARTS
}

interface Props {
  catalog: CatalogModel
  selectedId?: string | null
  diagnosedIds?: string[]
  onSelect?: (id: string) => void
  /** Crop to one component (used for the detail thumbnail). */
  focusId?: string | null
  className?: string
}

export default function WasherDiagram({ catalog, selectedId, diagnosedIds = [], onSelect, focusId, className }: Props) {
  const interactive = Boolean(onSelect) && !focusId
  const selected = catalog.components.find((c) => c.id === selectedId)
  const related = new Set(selected?.interactsWith ?? [])
  const numberOf = (id: string) => catalog.components.findIndex((c) => c.id === id) + 1
  const vb = focusId && PARTS[focusId] ? pad(PARTS[focusId].box).join(' ') : '0 0 600 760'

  const key = (id: string) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect?.(id)
    }
  }

  return (
    <svg
      viewBox={vb}
      className={`washer ${interactive ? 'is-interactive' : ''} ${focusId ? 'is-thumb' : ''} ${className ?? ''}`}
      role={interactive ? 'group' : 'img'}
      aria-label={focusId ? `Illustration of the ${catalog.components.find((c) => c.id === focusId)?.name}` : `Schematic cutaway diagram of the ${catalog.brand} ${catalog.model}`}
    >
      <defs>
        <pattern id="bp-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" className="grid-line" />
        </pattern>
      </defs>
      {!focusId && <rect x="-200" y="-200" width="1000" height="1200" fill="url(#bp-grid)" />}
      <rect x={40} y={20} width={520} height={700} rx={20} className="cabinet" />
      <path d="M 40 104 L 560 104" className="cabinet-line" />
      <rect x={190} y={50} width={120} height={36} rx={5} className="cabinet-detail" />
      <text x={250} y={73} className="cabinet-label" textAnchor="middle">detergent drawer</text>
      <path d="M 60 720 L 60 736 M 540 720 L 540 736" className="cabinet-line" />

      {ORDER.filter((id) => catalog.components.some((c) => c.id === id) && PARTS[id]).map((id) => {
        const comp = catalog.components.find((c) => c.id === id)!
        const state = [
          id === selectedId ? 'is-selected' : '',
          diagnosedIds.includes(id) ? 'is-diagnosed' : '',
          related.has(id) && id !== selectedId ? 'is-related' : '',
          focusId && id !== focusId ? 'is-dimmed' : '',
          focusId && id === focusId ? 'is-focus' : '',
        ].join(' ')
        return (
          <g
            key={id}
            className={`part ${state}`}
            data-part={id}
            {...(interactive ? {
              tabIndex: 0,
              role: 'button',
              'aria-label': `${numberOf(id)}. ${comp.name}${diagnosedIds.includes(id) ? ' (flagged by assessment)' : ''}`,
              'aria-pressed': id === selectedId,
              onClick: () => onSelect?.(id),
              onKeyDown: key(id),
            } : { 'aria-hidden': true })}
          >
            {PARTS[id].draw}
            {!focusId && (
              <g className="marker" transform={`translate(${PARTS[id].marker[0]} ${PARTS[id].marker[1]})`}>
                <circle r={11} />
                <text textAnchor="middle" dy="4">{numberOf(id)}</text>
              </g>
            )}
          </g>
        )
      })}
    </svg>
  )
}
