import { useCallback, useEffect, useLayoutEffect, useMemo, useState, useRef, useId, useTransition, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { Responsive, WidthProvider } from 'react-grid-layout/legacy'
import { toPng } from 'html-to-image'
import 'react-grid-layout/css/styles.css'
import 'react-resizable/css/styles.css'
import './App.css'

const ENABLE_STAGE_BREAKDOWN = false
const ENABLE_CLIENT_ALERTS = false // Alerts are now handled by the server scheduler

// Generate consistent cartoon animal avatar based on user ID/email
function generateCartoonAvatar(userId: string): React.ReactNode {
  // Better hash: djb2 for more even distribution
  let h = 5381
  for (let i = 0; i < userId.length; i++) {
    h = ((h << 5) + h + userId.charCodeAt(i)) >>> 0
  }

  const animalType = h % 10
  const colorIdx = (h >>> 4) % 12
  const expressionIdx = (h >>> 8) % 4 // 0: happy, 1: wink, 2: starry, 3: sleepy

  // Richer pastel palettes: [body, belly/accent, bg gradient start, bg gradient end]
  const palettes = [
    ['#ffb347', '#fff5e0', '#fff7ed', '#ffecd2'], // Warm orange
    ['#87ceeb', '#e8f4fd', '#e0f2fe', '#bae6fd'], // Sky blue
    ['#dda0dd', '#f5e6f5', '#fae8ff', '#f0abfc'], // Plum
    ['#98d8a0', '#e8f5e9', '#dcfce7', '#bbf7d0'], // Mint green
    ['#f4a6c0', '#fce4ec', '#fce7f3', '#fbcfe8'], // Rose pink
    ['#c4b5a0', '#f0ebe3', '#faf5ef', '#e8ddd0'], // Warm taupe
    ['#a8c8e8', '#e3eef8', '#e0ecf8', '#c5d8eb'], // Dusty blue
    ['#f0c27a', '#fdf6e3', '#fefce8', '#fef3c7'], // Buttercream
    ['#b8a9c9', '#ece7f2', '#f3e8ff', '#e9d5ff'], // Soft lavender
    ['#e8b4b8', '#fce8ea', '#fff1f2', '#ffe4e6'], // Blush
    ['#a0d2db', '#e0f4f6', '#ecfeff', '#cffafe'], // Aqua
    ['#d4a76a', '#f5e6d0', '#fef7ec', '#fde68a'], // Caramel
  ]

  const [body, belly, bgStart, bgEnd] = palettes[colorIdx]
  const earInner = '#ffb6c1'
  const cheekColor = '#ffb6c1'
  const noseColor = '#4a4a4a'

  // Eye expressions helper
  const eyes = (lx: number, rx: number, y: number, size: number) => {
    if (expressionIdx === 1) {
      // Wink: left eye normal, right eye is a cute arc
      return (<>
        <circle cx={lx} cy={y} r={size} fill="#2d2d2d" />
        <circle cx={lx} cy={y - size * 0.3} r={size * 0.4} fill="#fff" />
        <path d={`M ${rx - size} ${y} Q ${rx} ${y - size * 1.5} ${rx + size} ${y}`} stroke="#2d2d2d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>)
    }
    if (expressionIdx === 2) {
      // Starry sparkle eyes
      return (<>
        <circle cx={lx} cy={y} r={size * 1.1} fill="#2d2d2d" />
        <circle cx={rx} cy={y} r={size * 1.1} fill="#2d2d2d" />
        <text x={lx} y={y + 2} textAnchor="middle" fontSize={size * 2.4} fill="#fff">✦</text>
        <text x={rx} y={y + 2} textAnchor="middle" fontSize={size * 2.4} fill="#fff">✦</text>
      </>)
    }
    if (expressionIdx === 3) {
      // Sleepy happy ^_^ eyes
      return (<>
        <path d={`M ${lx - size} ${y} Q ${lx} ${y - size * 1.6} ${lx + size} ${y}`} stroke="#2d2d2d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        <path d={`M ${rx - size} ${y} Q ${rx} ${y - size * 1.6} ${rx + size} ${y}`} stroke="#2d2d2d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      </>)
    }
    // Default: big shiny round eyes
    return (<>
      <circle cx={lx} cy={y} r={size} fill="#2d2d2d" />
      <circle cx={rx} cy={y} r={size} fill="#2d2d2d" />
      <circle cx={lx - size * 0.25} cy={y - size * 0.3} r={size * 0.42} fill="#fff" />
      <circle cx={rx - size * 0.25} cy={y - size * 0.3} r={size * 0.42} fill="#fff" />
      <circle cx={lx + size * 0.25} cy={y + size * 0.2} r={size * 0.2} fill="#fff" />
      <circle cx={rx + size * 0.25} cy={y + size * 0.2} r={size * 0.2} fill="#fff" />
    </>)
  }

  // Smile helper
  const smile = (cx: number, cy: number, w: number) => (
    <path d={`M ${cx - w} ${cy} Q ${cx} ${cy + w * 0.9} ${cx + w} ${cy}`} stroke="#4a4a4a" strokeWidth="1.6" fill="none" strokeLinecap="round" />
  )

  // Cheeks helper
  const cheeks = (lx: number, rx: number, y: number, r: number) => (<>
    <circle cx={lx} cy={y} r={r} fill={cheekColor} opacity="0.35" />
    <circle cx={rx} cy={y} r={r} fill={cheekColor} opacity="0.35" />
  </>)

  // BG circle with soft gradient
  const bg = (id: string) => (<>
    <defs>
      <radialGradient id={id}><stop offset="0%" stopColor={bgStart} /><stop offset="100%" stopColor={bgEnd} /></radialGradient>
    </defs>
    <circle cx="50" cy="50" r="50" fill={`url(#${id})`} />
  </>)

  // 0: Cat
  if (animalType === 0) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgCat')}
        <polygon points="18,28 12,4 36,24" fill={body} />
        <polygon points="82,28 88,4 64,24" fill={body} />
        <polygon points="21,25 17,12 33,24" fill={earInner} opacity="0.6" />
        <polygon points="79,25 83,12 67,24" fill={earInner} opacity="0.6" />
        <circle cx="50" cy="54" r="28" fill={body} />
        <ellipse cx="50" cy="62" rx="14" ry="10" fill={belly} />
        {eyes(39, 61, 48, 4.2)}
        <ellipse cx="50" cy="57" rx="2.8" ry="2" fill={noseColor} />
        {smile(50, 60, 6)}
        {cheeks(32, 68, 58, 5.5)}
        <line x1="18" y1="54" x2="34" y2="56" stroke={body} strokeWidth="1.2" opacity="0.6" />
        <line x1="18" y1="58" x2="34" y2="59" stroke={body} strokeWidth="1.2" opacity="0.6" />
        <line x1="82" y1="54" x2="66" y2="56" stroke={body} strokeWidth="1.2" opacity="0.6" />
        <line x1="82" y1="58" x2="66" y2="59" stroke={body} strokeWidth="1.2" opacity="0.6" />
      </svg>
    )
  }

  // 1: Dog (Shiba-style)
  if (animalType === 1) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgDog')}
        <ellipse cx="24" cy="34" rx="12" ry="20" fill={body} transform="rotate(-15,24,34)" />
        <ellipse cx="76" cy="34" rx="12" ry="20" fill={body} transform="rotate(15,76,34)" />
        <circle cx="50" cy="54" r="29" fill={body} />
        <ellipse cx="50" cy="60" rx="18" ry="15" fill={belly} />
        {eyes(39, 61, 48, 4)}
        <ellipse cx="50" cy="58" rx="4" ry="3" fill={noseColor} />
        {smile(50, 62, 7)}
        {cheeks(31, 69, 60, 5)}
        <ellipse cx="50" cy="70" rx="5" ry="2.5" fill="#f9a8b8" opacity="0.7" />
      </svg>
    )
  }

  // 2: Bear
  if (animalType === 2) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgBear')}
        <circle cx="26" cy="26" r="13" fill={body} />
        <circle cx="74" cy="26" r="13" fill={body} />
        <circle cx="26" cy="26" r="7.5" fill={belly} />
        <circle cx="74" cy="26" r="7.5" fill={belly} />
        <circle cx="50" cy="54" r="30" fill={body} />
        <ellipse cx="50" cy="62" rx="16" ry="13" fill={belly} />
        {eyes(39, 61, 47, 3.8)}
        <ellipse cx="50" cy="58" rx="4.5" ry="3.5" fill={noseColor} />
        <path d="M 50 61 L 50 64" stroke={noseColor} strokeWidth="1.5" />
        {smile(50, 64, 6)}
        {cheeks(32, 68, 60, 5)}
      </svg>
    )
  }

  // 3: Rabbit
  if (animalType === 3) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgRabbit')}
        <ellipse cx="36" cy="16" rx="9" ry="24" fill={body} transform="rotate(-5,36,16)" />
        <ellipse cx="64" cy="16" rx="9" ry="24" fill={body} transform="rotate(5,64,16)" />
        <ellipse cx="36" cy="18" rx="4.5" ry="17" fill={earInner} opacity="0.5" transform="rotate(-5,36,18)" />
        <ellipse cx="64" cy="18" rx="4.5" ry="17" fill={earInner} opacity="0.5" transform="rotate(5,64,18)" />
        <circle cx="50" cy="56" r="28" fill={body} />
        <ellipse cx="50" cy="64" rx="13" ry="10" fill={belly} />
        {eyes(39, 61, 50, 4.5)}
        <path d="M 48 58 L 50 60 L 52 58" fill={earInner} stroke={earInner} strokeWidth="0.8" />
        {cheeks(31, 69, 60, 6)}
        {smile(50, 63, 5)}
        <rect x="47.5" y="64" width="2.5" height="3.5" fill="#fff" rx="1" />
        <rect x="50" y="64" width="2.5" height="3.5" fill="#fff" rx="1" />
      </svg>
    )
  }

  // 4: Fox
  if (animalType === 4) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgFox')}
        <polygon points="22,26 14,2 40,28" fill={body} />
        <polygon points="78,26 86,2 60,28" fill={body} />
        <polygon points="26,24 22,12 36,26" fill={belly} opacity="0.7" />
        <polygon points="74,24 78,12 64,26" fill={belly} opacity="0.7" />
        <circle cx="50" cy="54" r="28" fill={body} />
        <ellipse cx="50" cy="62" rx="18" ry="16" fill={belly} />
        {eyes(39, 61, 48, 3.8)}
        <circle cx="50" cy="57" r="3" fill={noseColor} />
        {smile(50, 60, 6)}
        {cheeks(31, 69, 58, 4.5)}
      </svg>
    )
  }

  // 5: Panda
  if (animalType === 5) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgPanda')}
        <circle cx="27" cy="27" r="12" fill="#3d3d3d" />
        <circle cx="73" cy="27" r="12" fill="#3d3d3d" />
        <circle cx="50" cy="54" r="29" fill="#fafafa" />
        <ellipse cx="38" cy="48" rx="10" ry="11" fill="#3d3d3d" rx-ry="8" />
        <ellipse cx="62" cy="48" rx="10" ry="11" fill="#3d3d3d" />
        {eyes(38, 62, 48, 4)}
        <ellipse cx="50" cy="60" rx="4" ry="3" fill="#3d3d3d" />
        {smile(50, 64, 5)}
        {cheeks(30, 70, 62, 5)}
      </svg>
    )
  }

  // 6: Penguin
  if (animalType === 6) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgPenguin')}
        <ellipse cx="50" cy="55" rx="28" ry="32" fill="#3d3d3d" />
        <ellipse cx="50" cy="60" rx="18" ry="24" fill={belly} />
        {eyes(40, 60, 46, 4.2)}
        <polygon points="50,54 45,60 55,60" fill="#ffb347" />
        {cheeks(32, 68, 56, 5)}
        {smile(50, 63, 5)}
        <ellipse cx="22" cy="58" rx="6" ry="14" fill="#3d3d3d" transform="rotate(20,22,58)" />
        <ellipse cx="78" cy="58" rx="6" ry="14" fill="#3d3d3d" transform="rotate(-20,78,58)" />
      </svg>
    )
  }

  // 7: Koala
  if (animalType === 7) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgKoala')}
        <circle cx="24" cy="40" r="14" fill={body} />
        <circle cx="76" cy="40" r="14" fill={body} />
        <circle cx="24" cy="40" r="8" fill={earInner} opacity="0.5" />
        <circle cx="76" cy="40" r="8" fill={earInner} opacity="0.5" />
        <circle cx="50" cy="55" r="29" fill={body} />
        <ellipse cx="50" cy="64" rx="14" ry="11" fill={belly} />
        {eyes(39, 61, 49, 3.5)}
        <ellipse cx="50" cy="60" rx="5.5" ry="4" fill="#3d3d3d" />
        {smile(50, 66, 5)}
        {cheeks(33, 67, 62, 5)}
      </svg>
    )
  }

  // 8: Hamster
  if (animalType === 8) {
    return (
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        {bg('bgHamster')}
        <circle cx="28" cy="32" r="10" fill={body} />
        <circle cx="72" cy="32" r="10" fill={body} />
        <circle cx="28" cy="32" r="5.5" fill={earInner} opacity="0.5" />
        <circle cx="72" cy="32" r="5.5" fill={earInner} opacity="0.5" />
        <ellipse cx="50" cy="56" rx="29" ry="28" fill={body} />
        <ellipse cx="50" cy="62" rx="20" ry="18" fill={belly} />
        {/* Big cheek pouches */}
        <ellipse cx="30" cy="60" rx="10" ry="9" fill={cheekColor} opacity="0.35" />
        <ellipse cx="70" cy="60" rx="10" ry="9" fill={cheekColor} opacity="0.35" />
        {eyes(40, 60, 50, 4)}
        <ellipse cx="50" cy="59" rx="2.5" ry="2" fill={noseColor} />
        {smile(50, 63, 5)}
        <line x1="50" y1="59" x2="50" y2="62" stroke={noseColor} strokeWidth="1.2" />
      </svg>
    )
  }

  // 9: Owl (default)
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%">
      {bg('bgOwl')}
      <polygon points="22,30 16,14 34,28" fill={body} />
      <polygon points="78,30 84,14 66,28" fill={body} />
      <ellipse cx="50" cy="56" rx="28" ry="30" fill={body} />
      <ellipse cx="50" cy="60" rx="16" ry="14" fill={belly} />
      {/* Big owl eye rings */}
      <circle cx="38" cy="48" r="11" fill={belly} />
      <circle cx="62" cy="48" r="11" fill={belly} />
      {eyes(38, 62, 48, 5)}
      <polygon points="50,56 47,61 53,61" fill="#e8a838" />
      {cheeks(28, 72, 60, 4)}
      {smile(50, 65, 4)}
      {/* Wing tufts */}
      <ellipse cx="22" cy="62" rx="5" ry="12" fill={body} opacity="0.7" transform="rotate(15,22,62)" />
      <ellipse cx="78" cy="62" rx="5" ry="12" fill={body} opacity="0.7" transform="rotate(-15,78,62)" />
    </svg>
  )
}

interface ConfirmationDialogProps {
  isOpen: boolean
  title: string
  message: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  isDanger?: boolean
  hideCancel?: boolean
  onConfirm: () => void
  onCancel: () => void
}

function ConfirmationDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isDanger = false,
  hideCancel = false,
  onConfirm,
  onCancel,
}: ConfirmationDialogProps) {
  if (!isOpen) return null

  return (
    <div className="dialog-overlay">
      <div className="dialog-container">
        <div className="dialog-header">{title}</div>
        <div className="dialog-body">{message}</div>
        <div className="dialog-footer">
          {!hideCancel && (
            <button type="button" className="btn-secondary" onClick={onCancel}>
              {cancelLabel}
            </button>
          )}
          <button
            type="button"
            className={isDanger ? 'btn-danger' : ''}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

interface ReportTrendPoint {
  date: string  // YYYY-MM-DD
  value: number | null
}

interface ReportItem {
  label: string
  source: string
  value: number | null
  prevValue: number | null
  wow: number | null
  goal: number
  meetsGoal: boolean
  runCount: number
  error: string | null
  url: string | null
  trendData: ReportTrendPoint[]
}

interface ReportSection {
  title: string
  goalLabel: string
  description: string
  metric: 'success-rate' | 'p50-duration'
  overallMeetsGoal: boolean
  items: ReportItem[]
}

interface ReportData {
  generatedAt: string
  sections: ReportSection[]
}

function ReportTrendChart({ trendData, goal, metric }: { trendData: ReportTrendPoint[]; goal: number; metric: 'success-rate' | 'p50-duration' }) {
  if (!trendData || trendData.length === 0) return null

  const W = 580
  const H = 240
  const PAD_L = 40
  const PAD_R = 34
  const PAD_T = 20
  const PAD_B = 32
  const chartW = W - PAD_L - PAD_R
  const chartH = H - PAD_T - PAD_B

  // Compute Y range — always start from 0
  const validValues = trendData.map(d => d.value).filter((v): v is number => v !== null)
  if (validValues.length === 0) return null

  // Goal in the same unit as value
  const goalVal = metric === 'p50-duration' ? goal * 60 : goal // p50-duration goal is in minutes, values in seconds

  const allVals = [...validValues, goalVal]
  const yMin = 0
  let yMax = Math.max(...allVals)

  // Add top padding
  const yRange = yMax - yMin || 1
  yMax = yMax + yRange * 0.1

  // For success-rate, cap at 100
  if (metric === 'success-rate') {
    yMax = Math.min(100, yMax)
    if (yMax < goal + 2) yMax = Math.min(100, goal + 2)
  }

  const toX = (i: number) => PAD_L + (i / (trendData.length - 1)) * chartW
  const toY = (v: number) => PAD_T + chartH - ((v - yMin) / (yMax - yMin)) * chartH

  // Build line path — null values treated as 0
  const allPoints = trendData.map((d, i) => ({ x: toX(i), y: toY(d.value ?? 0) }))

  const linePath = allPoints.length > 0
    ? allPoints.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ')
    : ''

  // Build area path (fill under the line)
  const areaPath = allPoints.length > 1
    ? (() => {
        const bottom = PAD_T + chartH
        let d = `M${allPoints[0].x},${bottom}`
        allPoints.forEach(p => { d += ` L${p.x},${p.y}` })
        d += ` L${allPoints[allPoints.length - 1].x},${bottom} Z`
        return d
      })()
    : ''

  // Goal line Y
  const goalY = toY(goalVal)

  // Format Y label
  const formatYLabel = (v: number) => {
    if (metric === 'success-rate') return `${Math.round(v)}%`
    return `${Math.round(v / 60)}m`
  }

  // X-axis date labels (show every day)
  const labelIndices: number[] = []
  for (let i = 0; i < trendData.length; i++) {
    labelIndices.push(i)
  }

  // Y-axis ticks
  const yTickCount = 4
  const yTicks: number[] = []
  for (let i = 0; i < yTickCount; i++) {
    yTicks.push(yMin + (i / (yTickCount - 1)) * (yMax - yMin))
  }

  return (
    <div className="report-trend-chart">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`}>
        {/* Grid lines */}
        {yTicks.map((tick, i) => (
          <line key={i} x1={PAD_L} x2={W - PAD_R} y1={toY(tick)} y2={toY(tick)}
            stroke="rgba(71, 85, 105, 0.3)" strokeWidth="1" />
        ))}

        {/* Area fill */}
        <path d={areaPath} fill="url(#trendGradient)" />

        {/* Gradient definition */}
        <defs>
          <linearGradient id="trendGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.01" />
          </linearGradient>
          <linearGradient id="lineGradient" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.3" />
            <stop offset="30%" stopColor="#60a5fa" stopOpacity="0.7" />
            <stop offset="70%" stopColor="#60a5fa" stopOpacity="0.7" />
            <stop offset="100%" stopColor="#60a5fa" stopOpacity="0.4" />
          </linearGradient>
        </defs>

        {/* Data line */}
        <path d={linePath} fill="none" stroke="url(#lineGradient)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />

        {/* Vertical dashed lines from data points to X-axis */}
        {trendData.map((d, i) => {
          if (d.value === null) return null
          const meetsGoal = metric === 'success-rate' ? d.value >= goalVal : d.value <= goalVal
          const lineColor = meetsGoal ? 'rgba(74, 222, 128, 0.10)' : 'rgba(251, 146, 60, 0.10)'
          return (
            <line key={`vl-${i}`} x1={toX(i)} x2={toX(i)} y1={toY(d.value)} y2={PAD_T + chartH}
              stroke={lineColor} strokeWidth="0.8" strokeDasharray="3 2" />
          )
        })}

        {/* Data points — subtle color by goal, white hollow for no-data */}
        {trendData.map((d, i) => {
          if (d.value === null) {
            // No data — white hollow point at 0
            return (
              <circle key={i} cx={toX(i)} cy={toY(0)} r="2.5" fill="none" stroke="rgba(255, 255, 255, 0.5)" strokeWidth="1">
                <title>{d.date}: no data</title>
              </circle>
            )
          }
          const meetsGoal = metric === 'success-rate' ? d.value >= goalVal : d.value <= goalVal
          const pointColor = meetsGoal ? 'rgba(74, 222, 128, 0.85)' : 'rgba(251, 146, 60, 0.85)'
          return (
            <circle key={i} cx={toX(i)} cy={toY(d.value)} r="2.5" fill={pointColor} stroke={pointColor} strokeWidth="0.5" strokeOpacity="0.4">
              <title>{d.date}: {metric === 'success-rate' ? `${d.value}%` : `${Math.floor(d.value / 60)}m ${Math.round(d.value % 60)}s`}</title>
            </circle>
          )
        })}

        {/* Goal line */}
        <line x1={PAD_L} x2={W - PAD_R} y1={goalY} y2={goalY}
          stroke="rgba(74, 222, 128, 0.35)" strokeWidth="0.8" strokeDasharray="4 3" />
        <text x={PAD_L - 6} y={goalY + 3} fill="rgba(74, 222, 128, 0.45)" fontSize="8" fontWeight="500" textAnchor="end">
          {metric === 'success-rate' ? `${goal}%` : `${goal}m`}
        </text>

        {/* Y-axis labels */}
        {yTicks.map((tick, i) => (
          <text key={i} x={PAD_L - 6} y={toY(tick) + 3} fill="#64748b" fontSize="9" textAnchor="end">
            {formatYLabel(tick)}
          </text>
        ))}

        {/* X-axis date labels */}
        {labelIndices.map((idx) => {
          const parts = trendData[idx].date.slice(5).split('-')
          const dateLabel = `${parseInt(parts[0])}/${parseInt(parts[1])}`
          return (
          <text key={idx} x={toX(idx)} y={H - 4} fill="#64748b" fontSize="9" textAnchor="middle">
            {dateLabel}
          </text>
          )
        })}
      </svg>
    </div>
  )
}

function ReportDialog({
  isOpen,
  loading,
  data,
  onClose,
}: {
  isOpen: boolean
  loading: boolean
  data: ReportData | null
  onClose: () => void
}) {
  const reportContentRef = useRef<HTMLDivElement>(null)
  const [savingImage, setSavingImage] = useState(false)
  const [expandedItem, setExpandedItem] = useState<{ sectionIdx: number; itemIdx: number } | null>(null)

  const handleSaveImage = async () => {
    if (!reportContentRef.current || !data) return
    setSavingImage(true)
    try {
      const el = reportContentRef.current
      const container = el.closest('.report-dialog') as HTMLElement | null

      // Temporarily remove scroll constraints so full content is captured
      const prevMaxHeight = container?.style.maxHeight ?? ''
      const prevOverflow = container?.style.overflow ?? ''
      if (container) {
        container.style.maxHeight = 'none'
        container.style.overflow = 'visible'
      }

      // Hide action buttons during capture
      const btns = el.querySelector('.report-header-actions') as HTMLElement | null
      if (btns) btns.style.display = 'none'

      const dataUrl = await toPng(el, {
        pixelRatio: 2,
        backgroundColor: '#0f172a',
      })

      // Restore styles
      if (btns) btns.style.display = ''
      if (container) {
        container.style.maxHeight = prevMaxHeight
        container.style.overflow = prevOverflow
      }

      const link = document.createElement('a')
      link.download = `cicd-report-${new Date().toISOString().slice(0, 10)}.png`
      link.href = dataUrl
      link.click()
    } catch (err) {
      console.error('[Report] Failed to save image:', err)
    } finally {
      setSavingImage(false)
    }
  }

  if (!isOpen) return null

  const formatValue = (item: ReportItem, metric: string) => {
    if (item.error) return <span className="report-item-error">Error</span>
    if (item.value === null) return <span className="report-item-value">N/A</span>
    if (metric === 'success-rate') {
      return (
        <span className={`report-item-value ${item.meetsGoal ? 'met' : 'not-met'}`}>
          {item.value}%
        </span>
      )
    }
    return (
      <span className={`report-item-value ${item.meetsGoal ? 'met' : 'not-met'}`}>
        {Math.floor(item.value / 60)}m {item.value % 60}s
      </span>
    )
  }

  const formatWow = (item: ReportItem, metric: string) => {
    if (item.error || item.wow === null) {
      return <span className="report-item-wow neutral">--</span>
    }
    // For success-rate: positive = good (higher is better)
    // For p50-duration: negative = good (lower/faster is better)
    const isGood = metric === 'success-rate' ? item.wow >= 0 : item.wow <= 0
    const arrow = item.wow > 0 ? '\u25B2' : item.wow < 0 ? '\u25BC' : ''
    const sign = item.wow > 0 ? '+' : ''
    const suffix = '%'
    return (
      <span className={`report-item-wow ${isGood ? 'good' : 'bad'}`}>
        {arrow}{sign}{item.wow}{suffix}
      </span>
    )
  }

  const handleCopy = () => {
    if (!data) return
    const lines: string[] = [`CI/CD Health Report — ${new Date(data.generatedAt).toLocaleDateString()}`, '']
    data.sections.forEach((section) => {
      const overall = section.overallMeetsGoal ? 'PASS' : 'NEEDS ATTENTION'
      lines.push(`${section.title} [${overall}]`)
      section.items.forEach((item) => {
        const dot = item.error ? '-' : (item.meetsGoal || item.value === null) ? '+' : '-'
        const val =
          item.error
            ? 'Error'
            : item.value === null
              ? 'N/A'
              : section.metric === 'success-rate'
                ? `${item.value}%`
                : `${Math.floor(item.value / 60)}m ${item.value % 60}s`
        const goalStr =
          section.metric === 'success-rate' ? `goal ${item.goal}%` : `goal ${item.goal}m`
        const wowStr = item.wow !== null
          ? (section.metric === 'success-rate'
            ? `, WoW ${item.wow > 0 ? '+' : ''}${item.wow}%`
            : `, WoW ${item.wow > 0 ? '+' : ''}${item.wow}%`)
          : ''
        lines.push(`  ${dot} ${item.label}: ${val} (${goalStr}, ${item.runCount} runs${wowStr})`)
      })
      lines.push('')
    })
    navigator.clipboard.writeText(lines.join('\n'))
  }

  const getSectionIcon = (title: string) => {
    if (title.includes('Android')) {
      return (
        <svg style={{ opacity: 0.7, display: 'block' }} viewBox="0 0 576 512" width="20" height="20" fill="currentColor">
          <path d="M420.55,301.93a24,24,0,1,1,24-24,24,24,0,0,1-24,24m-265.1,0a24,24,0,1,1,24-24,24,24,0,0,1-24,24m273.7-144.48,47.94-83a10,10,0,1,0-17.36-10l-48.53,84.07a255.48,255.48,0,0,0-246.4,0l-48.53-84.07a10,10,0,1,0-17.36,10l47.94,83C66.57,204.4,0,298.46,0,407.17H576C576,298.46,509.43,204.4,429.15,157.45Z"/>
        </svg>
      )
    }
    if (title.includes('iOS')) {
      return (
        <svg style={{ opacity: 0.7, display: 'block' }} viewBox="0 0 384 512" width="15" height="20" fill="currentColor">
          <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 52.3-11.4 69.5-34.3z"/>
        </svg>
      )
    }
    if (title.includes('QE')) {
      return <span style={{ fontSize: '16px', opacity: 0.7, display: 'flex', alignItems: 'center', lineHeight: 1 }}>{'\uD83D\uDD27'}</span>
    }
    return null
  }

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog-container report-dialog" onClick={(e) => e.stopPropagation()}>
        <div ref={reportContentRef}>
          <div className="dialog-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span>CI/CD/QE Health Report</span>
            {data && (
              <div className="report-header-actions" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <button className="report-copy-btn" onClick={handleSaveImage} disabled={savingImage}>{savingImage ? 'Saving...' : 'Save Image'}</button>
                <button className="report-copy-btn" onClick={handleCopy}>Copy</button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="report-loading">
              <div className="report-spinner" />
              <span>Generating report...</span>
            </div>
          ) : data ? (
            <div className="dialog-body" style={{ padding: 0 }}>
              {data.sections.map((section, si) => (
              <div className="report-section" key={si}>
                <div className="report-section-header">
                  <div className={`report-status-dot ${section.overallMeetsGoal ? 'green' : 'yellow'}`} />
                  <span className="report-section-title">{section.title}</span>
                  {getSectionIcon(section.title)}
                  <span className="report-goal-tag">{section.goalLabel}</span>
                </div>
                {section.items.map((item, ii) => {
                  const isExpanded = expandedItem?.sectionIdx === si && expandedItem?.itemIdx === ii
                  const hasTrend = item.trendData && item.trendData.length > 0 && item.trendData.some(d => d.value !== null)
                  const trendChart = hasTrend ? (
                    <div className={`report-trend-inline ${isExpanded ? 'expanded' : 'collapsed'}`}>
                      <ReportTrendChart trendData={item.trendData} goal={item.goal} metric={section.metric} />
                    </div>
                  ) : null
                  return (
                  <div key={ii} className="report-item-wrapper">
                    <div className={`report-item ${isExpanded ? 'hovered' : ''}`}
                      onClick={() => {
                        if (hasTrend) {
                          setExpandedItem(isExpanded ? null : { sectionIdx: si, itemIdx: ii })
                        }
                      }}
                    >
                      <div className={`report-status-dot ${item.error ? 'gray' : (item.meetsGoal || item.value === null) ? 'green' : 'yellow'}`} />
                    <span className="report-item-source">
                      {item.source === 'github'
                        ? <svg height="14" viewBox="0 0 16 16" width="14" fill="currentColor" style={{ opacity: 0.8, display: 'block' }}><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>
                        : <svg height="14" viewBox="0 0 16 16" width="14" fill="currentColor" style={{ opacity: 0.8, display: 'block' }}><path fillRule="evenodd" clipRule="evenodd" d="M15.3702 13.6799L11.3702 1.67989C11.3006 1.47291 11.1652 1.29438 10.9846 1.17159C10.804 1.0488 10.5882 0.988513 10.3702 0.999896H5.63017C5.42052 0.999354 5.21598 1.0647 5.04551 1.18672C4.87504 1.30875 4.74724 1.48127 4.68015 1.67989L0.630165 13.6799C0.577646 13.8346 0.56382 13.9998 0.589943 14.1611C0.616066 14.3225 0.681335 14.4749 0.780007 14.6052C0.878678 14.7354 1.00778 14.8395 1.15598 14.9083C1.30419 14.9771 1.46699 15.0086 1.63017 14.9999H4.56016C4.76809 14.9984 4.97035 14.932 5.13883 14.8101C5.30731 14.6883 5.43363 14.5169 5.50016 14.3199L6.11015 12.5399L9.11015 14.8099C9.28448 14.9362 9.49495 15.0028 9.71018 14.9999H14.3902C14.5517 15.0052 14.7121 14.9712 14.8576 14.901C15.0032 14.8307 15.1295 14.7263 15.2259 14.5965C15.3222 14.4668 15.3856 14.3156 15.4107 14.156C15.4359 13.9963 15.422 13.833 15.3702 13.6799ZM9.75016 14.3399C9.67748 14.3399 9.60693 14.3153 9.55015 14.2699L3.90018 10.0799L3.81016 10.0099H6.81016L6.89017 9.79988L7.89017 7.26988L10.1302 13.8999C10.1482 13.9555 10.1515 14.0148 10.1399 14.072C10.1283 14.1293 10.1022 14.1826 10.064 14.2269C10.0258 14.2711 9.97689 14.3047 9.92191 14.3245C9.86694 14.3443 9.80778 14.3496 9.75016 14.3399V14.3399ZM14.4201 14.3399H10.7002C10.7749 14.1262 10.7749 13.8935 10.7002 13.6799L6.65018 1.67989H10.3702C10.4408 1.68024 10.5095 1.70258 10.5669 1.74379C10.6242 1.78501 10.6673 1.84308 10.6902 1.9099L14.7402 13.9099C14.7538 13.9597 14.756 14.012 14.7464 14.0628C14.7369 14.1136 14.7159 14.1615 14.6851 14.203C14.6542 14.2444 14.6144 14.2783 14.5685 14.302C14.5226 14.3257 14.4718 14.3387 14.4201 14.3399V14.3399Z"/></svg>
                      }
                    </span>
                    <span className="report-item-label">
                      <a className="report-item-link" onClick={(e) => { e.stopPropagation(); if (item.url) window.open(item.url, '_blank') }}>{item.label}</a>
                    </span>
                    {formatValue(item, section.metric)}
                    {formatWow(item, section.metric)}
                    <span className="report-item-goal">
                      {section.metric === 'success-rate' ? `\u2265${item.goal}%` : `\u2264${item.goal}m`}
                    </span>
                    </div>
                    {trendChart}
                  </div>
                  )
                })}
              </div>
            ))}
          </div>
        ) : null}
        </div>

        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

interface GitHubRateLimitResponse {
  available: boolean;
  message?: string;
  limit?: number;
  remaining?: number;
  reset?: number;
  used?: number;
  lastUpdated?: string;
  resource?: string;
  percentUsed?: number;
  resetIn?: number;
  resetAt?: string;
}

interface EditableTitleProps {
  title: string
  url?: string
  isCiPipeline?: boolean
  source?: 'ado' | 'github'
  onRename?: (newName: string) => void
}

function EditableTitle({ title, url, isCiPipeline, source, onRename }: EditableTitleProps) {
  const [isEditing, setIsEditing] = useState(false)
  const [editedTitle, setEditedTitle] = useState(title)

  useEffect(() => {
    setEditedTitle(title)
  }, [title])

  const handleSave = () => {
    if (editedTitle.trim() && editedTitle !== title && onRename) {
      onRename(editedTitle.trim())
    }
    setIsEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleSave()
    } else if (e.key === 'Escape') {
      setEditedTitle(title)
      setIsEditing(false)
    }
    e.stopPropagation()
  }

  if (isEditing) {
    return (
      <div className="dashboard-card-title-edit" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <input
          type="text"
          value={editedTitle}
          onChange={(e) => setEditedTitle(e.target.value)}
          onBlur={handleSave}
          onKeyDown={handleKeyDown}
          autoFocus
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: '#1e293b',
            border: '1px solid #475569',
            borderRadius: '4px',
            color: '#e2e8f0',
            fontSize: '14px',
            padding: '2px 8px',
            width: '100%',
            outline: 'none',
          }}
        />
      </div>
    )
  }

  return (
    <div className="dashboard-card-title-container" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      <a href={url} className="dashboard-card-title" target="_blank" rel="noreferrer" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        {isCiPipeline && <span className="pipeline-star">★</span>}
        <span>{title}</span>
        {source === 'github' && <svg height="14" viewBox="0 0 16 16" width="14" fill="currentColor" style={{ opacity: 0.8 }}><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>}
      </a>
      {onRename && (
        <button
          type="button"
          className="edit-title-btn"
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setIsEditing(true)
          }}
          style={{
            background: 'none',
            border: 'none',
            color: '#64748b',
            cursor: 'pointer',
            padding: '2px',
            display: 'flex',
            alignItems: 'center',
            opacity: 0,
            transition: 'opacity 0.2s',
          }}
          aria-label="Edit title"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path>
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path>
          </svg>
        </button>
      )}
      <style>{`
        .dashboard-card-header:hover .edit-title-btn {
          opacity: 1 !important;
        }
        .edit-title-btn:hover {
          color: #94a3b8 !important;
        }
      `}</style>
    </div>
  )
}


// --- Backend Sync Hook ---
function useBackendSync(
  items: PipelineDashboard[],
  setItems: React.Dispatch<React.SetStateAction<PipelineDashboard[]>>,
  layouts: LayoutsByBreakpoint,
  setLayouts: React.Dispatch<React.SetStateAction<LayoutsByBreakpoint>>,
  windowConfig: { mode: RecentWindowMode; value: number },
  // setWindowConfig: React.Dispatch<React.SetStateAction<{ mode: RecentWindowMode; value: number }>>,
  alertCooldowns: Record<string, number>,
  setAlertCooldowns: React.Dispatch<React.SetStateAction<Record<string, number>>>,
): boolean {
  const [isLoaded, setIsLoaded] = useState(false);
  // Track if we need to load layouts from server or use local defaults/storage
  // Ideally, use layouts from server if loaded.

  // Load from backend on mount and poll for updates (alerts)
  // We only pull alerts and cooldowns on subsequent polls to avoid overwriting active edits to layout/items?
  // Actually, simplistic approach: full poll every 30s. If user is editing, we might overwrite.
  // Better: Only update alert history from poll if items match.
  // For now, let's keep it simple: Fetch full config every 30s but only merge alerts/cooldowns if structure is stable.
  useEffect(() => {
    let active = true;
    const fetchData = () => {
        fetch('/api/config')
        .then(res => {
            if (!res.ok) throw new Error('Failed to fetch config');
            return res.json();
        })
        .then(data => {
            if (!active) return;
            console.log('[Backend Sync] Loaded config:', data);

            if (data.items && Array.isArray(data.items)) {
                setItems(() => {
                    // Smart Merge: Only update histories, keep local edits if any?
                    // For now, simple replace is safer for sync, but risky for concurrent edits.
                    // Given single user mostly -> Replace is okay.
                    // However, let's try to preserve layout/order if IDs match?
                    // Actually, for alert monitoring, we just want the latest alert status.
                    return data.items.map((newItem: any) => {
                        // Auto-detect GitHub source if missing
                        if (!newItem.source && newItem.orgUrl && newItem.orgUrl.includes('github.com')) {
                            newItem.source = 'github';
                        }
                        return newItem;
                    });
                });
            }

            if (!isLoaded && data.layouts && typeof data.layouts === 'object' && Object.keys(data.layouts).length > 0) {
                 // Only set layouts on first load to prevent resetting drags if user is interacting
                 // However, if we don't sync layouts, user on another tab won't see updates.
                 // For now, optimize for single user - no sync mid-drag.
                 // Ideally we'd compare timestamps or hashes.
                const forced = Object.entries(data.layouts).reduce((acc, [bp, list]) => {
                  if (Array.isArray(list)) {
                            const cols = LAYOUT_COLS[bp as keyof typeof LAYOUT_COLS] || 1
                            acc[bp] = list.map((l: any) => {
                                const isOldFormat = (l.w && l.w > 1) || (l.x || 0) >= 3;
                                return {
                                    ...l,
                                    w: 1,
                                    h: 12,
                                    x: isOldFormat
                                        ? Math.min(cols - 1, Math.floor((l.x || 0) / 4))
                                        : Math.min(cols - 1, l.x || 0)
                                }
                            })
                        }
                        return acc
                    }, {} as any);
                    setLayouts(forced);
                } else {
                    // Start from scratch?
                }

            // Always take window config if first load -> DISABLED to enforce 7 days default on refresh
            // if (!isLoaded && data.windowConfig) setWindowConfig(data.windowConfig);

            if (data.alertCooldowns) setAlertCooldowns(data.alertCooldowns);
            if (active) setIsLoaded(true);
        })
        .catch(err => {
            console.error('[Backend Sync] Failed to load config', err);
            if (active) setIsLoaded(true);
        });
    };

    fetchData(); // Initial load
    const interval = setInterval(fetchData, 30000); // Poll every 30s
    return () => {
        active = false;
        clearInterval(interval);
    }
  }, []); // Empty dependency array -> set up once

  // Use a ref to hold the latest config so our save function always has access to current state
  // without needing to be recreated on every render.
  const configRef = useRef({ items, layouts, windowConfig: undefined, alertCooldowns });
  useEffect(() => {
    // excluded windowConfig from save to prevent persisting user view preferences
    configRef.current = { items, layouts, windowConfig: undefined, alertCooldowns };
  }, [items, layouts, alertCooldowns]);

  const saveToBackend = useCallback(() => {
    const dataToSave = configRef.current;
    console.log('[Backend Sync] Saving config...', {
        itemCount: dataToSave.items?.length,
        alertCount: dataToSave.items?.reduce((acc, i) => acc + (i.alerts?.length || 0), 0)
    });
    fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dataToSave)
    }).catch(err => console.error('[Backend Sync] Failed to save config', err));
  }, []);

  // Split triggers:
  // 1. Critical User Changes (Dashboards, Layouts, Window Config) -> Fast debounce (500ms)
  //    These are explicit user actions and should be persisted quickly.
  useEffect(() => {
    if (!isLoaded) return;
    // Debounce Save for user actions
    const timer = setTimeout(saveToBackend, 500);
    return () => clearTimeout(timer);
  }, [items, layouts, windowConfig, isLoaded, saveToBackend]);

  // 2. Background/High-Frequency Changes (Alert Cooldowns) -> Slow/Throttled debounce (2000ms)
  //    This prevents high-frequency alert updates (e.g. from fetchStats) from resetting the timer
  //    for critical user changes. Separation ensures user deletions are saved even if alerts keep firing.
  useEffect(() => {
    if (!isLoaded) return;
    const timer = setTimeout(saveToBackend, 2000);
    return () => clearTimeout(timer);
  }, [alertCooldowns, isLoaded, saveToBackend]);

  // 3. Safety Net: Save on page unload/refresh to ensure data is not lost on quick exit
  //    Uses 'pagehide' event and fetch with keepalive:true.
  const isLoadedRef = useRef(isLoaded);
  useEffect(() => { isLoadedRef.current = isLoaded; }, [isLoaded]);

  useEffect(() => {
    const handleUnload = () => {
      if (!isLoadedRef.current) return;

      const dataToSave = configRef.current;
      // Using fetch with keepalive: true allows the request to complete even after the page unloads
      fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToSave),
        keepalive: true
      }).catch(err => console.error('[Backend Sync] Failed to save on unload', err));
    };

    window.addEventListener('pagehide', handleUnload);
    return () => window.removeEventListener('pagehide', handleUnload);
  }, []);

  return isLoaded;
}
// -------------------------

const ResponsiveGridLayout = WidthProvider(Responsive)

const LAYOUT_COLS = { lg: 3, md: 2, sm: 1, xs: 1, xxs: 1 }
const LAYOUT_BREAKPOINTS = { lg: 1200, md: 800, sm: 480, xs: 0, xxs: 0 }

type RunStatus = 'queued' | 'running' | 'completed' | 'failed' | 'canceled' | 'other' | null

type RecentWindowMode = 'runs' | 'days'

type BranchFilter = 'all' | 'main' | 'merge-queue' | 'pr'

type AlertType = 'queue-duration' | 'queue-count' | 'significant-queuing' | 'run-duration' | 'new-failure' | 'consecutive-failure' | 'consecutive-failure-icm'

type DashboardCardType = 'standard' | 'efficiency' | 'stage-breakdown'

interface PipelineDashboard {
  id: string
  name: string
  definitionId: string
  source?: 'ado' | 'github'
  orgUrl?: string
  project?: string
  alerts?: PipelineAlertConfig[]
  cardType?: DashboardCardType
}

interface PipelineAlertConfig {
  type: AlertType
  threshold: number // For consecutive-failure, this can serve as the count N
  webhookUrl: string
  // Target branch for this alert; if omitted, applies to all branches
  branch?: BranchFilter
  // Minimum interval between triggers in hours; if omitted or <= 0, no time-based limit
  cooldownHours?: number
  // Extended fields for GHA failure alerts
  primaryOwner?: string
  backupOwner?: string
  // IcM Specific
  icmRoutingId?: string
  icmSeverity?: number
  icmKey?: string
  history?: AlertHistoryEntry[]
  // Enable/disable toggle (defaults to true if omitted)
  enabled?: boolean
}

function isSameAlert(a: PipelineAlertConfig, b: PipelineAlertConfig): boolean {
  return (
    a.type === b.type &&
    a.threshold === b.threshold &&
    a.webhookUrl === b.webhookUrl &&
    a.branch === b.branch &&
    a.cooldownHours === b.cooldownHours
  )
}

interface AlertHistoryEntry {
  timestamp: number
  success: boolean
  status?: number
  error?: string
  // Enhanced record fields
  runNumber?: string | number
  runLink?: string
  payload?: any
  isTest?: boolean
}

interface MergeQueueData {
  name: string
  url: string
  count: number
  avgDuration: string
  oldestQueuedDate?: string | null
  mergeCount: string
  error?: string
}

function DurationTimer({ dateString }: { dateString?: string | null }) {
  const [duration, setDuration] = useState<string>('0m 0s')

  useEffect(() => {
    if (!dateString) {
      setDuration('0m 0s')
      return
    }

    const startDate = new Date(dateString)

    // Validate date
    if (isNaN(startDate.getTime())) {
      setDuration('Invalid Date')
      return
    }

    const update = () => {
      const now = new Date()
      const diff = Math.max(0, now.getTime() - startDate.getTime())

      const hours = Math.floor(diff / 3600000)
      const minutes = Math.floor((diff % 3600000) / 60000)
      const seconds = Math.floor((diff % 60000) / 1000)

      if (hours > 0) {
        setDuration(`${hours}h ${minutes}m ${seconds}s`)
      } else {
        setDuration(`${minutes}m ${seconds}s`)
      }
    }

    // Initial update
    update()

    const interval = setInterval(update, 1000)
    return () => clearInterval(interval)
  }, [dateString])

  return <span>{duration}</span>
}

interface PipelineTotals {
  queued: number
  running: number
  completed: number
  failed: number
  canceled: number
  other: number
}

interface PipelineAverages {
  queuedWaitSeconds: number | null
  completedDurationSeconds: number | null
  runningDurationSeconds: number | null
  completedQueueWaitSeconds?: number | null
  completedTotalDurationSeconds?: number | null
  maxQueuedWaitSeconds?: number | null
  maxRunningDurationSeconds?: number | null
}

interface PipelineRun {
  id: number
  state?: string
  status?: string
  result?: string
  queueTime?: string
  startTime?: string
  finishTime?: string
  url?: string
  sourceBranch?: string
  stages?: { name: string; duration: number }[]
}

interface AvgStageTimelineData {
  sampleCount: number
  avgTotalWallClockSeconds: number
  stages: {
    name: string
    result: string
    durationSeconds: number
    avgDurationSeconds: number
    p50DurationSeconds: number
    p75DurationSeconds: number
    p90DurationSeconds: number
    avgStartOffsetSeconds: number
    avgFinishOffsetSeconds: number
    stageSampleCount: number
    avgOrderIndex?: number
  }[]
}

interface PipelineStats {
  definitionId: string
  name: string
  orgUrl: string
  project: string
  pipelineUrl: string
  latestRunStatus: RunStatus
  latestRunId: number | null
  latestRunUrl: string | null
  latestRunLabel: string | null
  longestQueuedRunId?: number | null
  longestQueuedRunUrl?: string | null
  longestRunningRunId?: number | null
  longestRunningRunUrl?: string | null
  totals: PipelineTotals
  averages: PipelineAverages
  percentiles?: {
    completedQueueWaitSeconds: { p50: number | null; p75: number | null; p90: number | null };
    completedDurationSeconds: { p50: number | null; p75: number | null; p90: number | null };
    completedTotalDurationSeconds: { p50: number | null; p75: number | null; p90: number | null };
  };
  rawRuns?: PipelineRun[]
}

type MetricMode = 'avg' | 'p50' | 'p75' | 'p90'

// --- CLIENT-SIDE STATS CALCULATION HELPERS ---

function mapRunStatus(run: PipelineRun): RunStatus {
  const state = (run.state || run.status || '').toLowerCase()
  const result = (run.result || '').toLowerCase()

  if (['queued', 'notstarted', 'pending', 'waiting', 'requested'].includes(state)) return 'queued'
  if (['inprogress', 'in_progress', 'cancelling', 'postponed'].includes(state)) return 'running'

  if (state === 'completed') {
    if (['succeeded', 'partiallysucceeded', 'success'].includes(result)) return 'completed'
    if (['failed', 'failure', 'timed_out'].includes(result)) return 'failed'
    if (['canceled', 'cancelled'].includes(result)) return 'canceled'
  }

  return 'other'
}

function parseDate(value?: string | null): Date | null {
  if (!value) return null
  const d = new Date(value)
  return isNaN(d.getTime()) ? null : d
}

function calculatePercentile(values: number[], p: number): number | null {
  if (values.length === 0) return null
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.ceil((p / 100) * sorted.length) - 1
  return sorted[Math.max(0, index)]
}

function filterRunsByWindow(runs: PipelineRun[], config: { mode: RecentWindowMode; value: number }): PipelineRun[] {
  if (!runs || runs.length === 0) return []

  if (config.mode === 'days') {
     const now = Date.now()
     const msPerDay = 24 * 60 * 60 * 1000
    // Keep consistent with time of check (now)
     const cutoff = now - (config.value * msPerDay)
     return runs.filter(r => {
        const d = parseDate(r.startTime || r.queueTime)
        return d && d.getTime() >= cutoff
     })
  } else {
     // Legacy/Fallback 'runs' mode (though UI for this is being removed, keep logic safe)
     if (config.value > 0) return runs.slice(0, config.value)
     return runs
  }
}

function computeLocalStats(baseStats: PipelineStats, filteredRuns: PipelineRun[]): PipelineStats {
  const sortedRuns = [...filteredRuns].sort((a, b) => {
    const ad = parseDate(a.queueTime || a.startTime || '')
    const bd = parseDate(b.queueTime || b.startTime || '')
    return (bd?.getTime() || 0) - (ad?.getTime() || 0)
  })

  const latest = sortedRuns[0]
  const latestStatus = latest ? mapRunStatus(latest) : null

  const latestRunLabel = latest
    ? `#${(latest as any).buildNumber ?? latest.id}${
        (latest as any).sourceVersionMessage ? ` • ${(latest as any).sourceVersionMessage}` : ''
      }`
    : null

  // Approximate latest URL from the run itself if available, else keep existing or generic
  const latestRunUrl = latest?.url || baseStats.latestRunUrl

  const totals = { queued: 0, running: 0, completed: 0, failed: 0, canceled: 0, other: 0 }

  let totalQueuedWait = 0
  let queuedCountForAvg = 0
  let maxQueuedWait = 0
  let longestQueuedRunId: number | null = null

  let totalCompletedDuration = 0
  let completedCountForAvg = 0

  let totalRunningDuration = 0
  let runningCountForAvg = 0
  let maxRunningDuration = 0
  let longestRunningRunId: number | null = null

  let totalCompletedQueueWait = 0
  let completedQueueWaitCount = 0

  let totalCompletedTotalDuration = 0
  let completedTotalDurationCount = 0

  const completedQueueWaitValues: number[] = []
  const completedDurationValues: number[] = []
  const completedTotalDurationValues: number[] = []

  const now = Date.now()

  for (const run of filteredRuns) {
    const s = mapRunStatus(run)
    if (totals[s as keyof typeof totals] !== undefined) {
      totals[s as keyof typeof totals]++
    } else {
      totals['other']++
    }

    if (s === 'queued') {
      const q = parseDate(run.queueTime)
      if (q) {
        const wait = (now - q.getTime()) / 1000
        totalQueuedWait += wait
        queuedCountForAvg++
        if (wait > maxQueuedWait) {
          maxQueuedWait = wait
          longestQueuedRunId = run.id
        }
      }
    }

    if (s === 'running') {
      const start = parseDate(run.startTime)
      if (start) {
        const dur = (now - start.getTime()) / 1000
        totalRunningDuration += dur
        runningCountForAvg++
        if (dur > maxRunningDuration) {
          maxRunningDuration = dur
          longestRunningRunId = run.id
        }
      }
    }

    if (s === 'completed') {
      const start = parseDate(run.startTime)
      const finish = parseDate(run.finishTime)
      const queue = parseDate(run.queueTime)

      if (start && finish) {
        const dur = (finish.getTime() - start.getTime()) / 1000
        totalCompletedDuration += dur
        completedCountForAvg++
        completedDurationValues.push(dur)
      }

      if (queue && start) {
        let val = (start.getTime() - queue.getTime()) / 1000
        if (val > 4 * 3600) val = 0
        totalCompletedQueueWait += val
        completedQueueWaitCount++
        completedQueueWaitValues.push(val)
      }

      if (queue && finish) {
        let val = (finish.getTime() - queue.getTime()) / 1000
        if (start) {
          const rawQ = (start.getTime() - queue.getTime()) / 1000
          if (rawQ > 4 * 3600) {
            val = (finish.getTime() - start.getTime()) / 1000
          }
        }
        totalCompletedTotalDuration += val
        completedTotalDurationCount++
        completedTotalDurationValues.push(val)
      }
    }
  }

  const longestQueuedRun = filteredRuns.find((r) => r.id === longestQueuedRunId)
  const longestRunningRun = filteredRuns.find((r) => r.id === longestRunningRunId)

  return {
    ...baseStats,
    latestRunStatus: latestStatus,
    latestRunId: latest?.id ?? null,
    latestRunUrl: latestRunUrl,
    latestRunLabel: latestRunLabel,
    longestQueuedRunId: longestQueuedRunId,
    longestQueuedRunUrl: longestQueuedRun?.url || baseStats.longestQueuedRunUrl,
    longestRunningRunId: longestRunningRunId,
    longestRunningRunUrl: longestRunningRun?.url || baseStats.longestRunningRunUrl,
    totals: totals,
    averages: {
      queuedWaitSeconds: queuedCountForAvg ? totalQueuedWait / queuedCountForAvg : null,
      completedDurationSeconds: completedCountForAvg ? totalCompletedDuration / completedCountForAvg : null,
      runningDurationSeconds: runningCountForAvg ? totalRunningDuration / runningCountForAvg : null,
      completedQueueWaitSeconds: completedQueueWaitCount
        ? totalCompletedQueueWait / completedQueueWaitCount
        : null,
      completedTotalDurationSeconds: completedTotalDurationCount
        ? totalCompletedTotalDuration / completedTotalDurationCount
        : null,
      maxQueuedWaitSeconds: queuedCountForAvg ? maxQueuedWait : null,
      maxRunningDurationSeconds: runningCountForAvg ? maxRunningDuration : null,
    },
    percentiles: {
      completedQueueWaitSeconds: {
        p50: calculatePercentile(completedQueueWaitValues, 50),
        p75: calculatePercentile(completedQueueWaitValues, 75),
        p90: calculatePercentile(completedQueueWaitValues, 90),
      },
      completedDurationSeconds: {
        p50: calculatePercentile(completedDurationValues, 50),
        p75: calculatePercentile(completedDurationValues, 75),
        p90: calculatePercentile(completedDurationValues, 90),
      },
      completedTotalDurationSeconds: {
        p50: calculatePercentile(completedTotalDurationValues, 50),
        p75: calculatePercentile(completedTotalDurationValues, 75),
        p90: calculatePercentile(completedTotalDurationValues, 90),
      },
    },
    rawRuns: filteredRuns,
  }
}

// ---------------------------------------------

interface NewDashboardState {
  open: boolean
  name: string
  definitionId: string
  cardType: DashboardCardType
  source: 'ado' | 'github'
}

const ORG_URL = 'https://contoso.visualstudio.com'
const PROJECT = 'MobileApps'

const REPORT_CONFIG = {
  sections: [
    {
      title: 'Android CI/CD Reliability',
      metric: 'success-rate' as const,
      goalLabel: 'CI 95%, CD 90% (7D success rate on main branch)',
      items: [
        { label: '[CI] Android PR', definitionId: 'android-pr.yml', source: 'github' as const, repo: 'app-android', branchFilter: 'main' as const, goal: 95 },
        { label: '[CI] Android Snapshot check', definitionId: '59514', source: 'ado' as const, branchFilter: 'main' as const, goal: 95 },
        { label: '[CD] Android AppCenter Distribution', definitionId: '50255', source: 'ado' as const, branchFilter: 'main' as const, goal: 90 },
      ],
    },
    {
      title: 'iOS CI/CD Reliability',
      metric: 'success-rate' as const,
      goalLabel: 'CI 95%, CD 90% (7D success rate on main branch)',
      items: [
        { label: '[CI] iOS PR', definitionId: 'ios-build-validation.yml', source: 'github' as const, repo: 'app-ios', branchFilter: 'main' as const, goal: 95 },
        { label: '[CI] iOS PR Maestro Test', definitionId: 'ios-maestro-pr-test.yml', source: 'github' as const, repo: 'app-ios', branchFilter: 'main' as const, goal: 95 },
        { label: '[CD] iOS AppCenter Distribution', definitionId: '50207', source: 'ado' as const, branchFilter: 'main' as const, goal: 90 },
      ],
    },
    {
      title: 'Android CI/CD Efficiency',
      metric: 'p50-duration' as const,
      goalLabel: 'CI 20m (7D P50 PR), CD 30m (7D P50 main)',
      items: [
        { label: '[CI] Android PR', definitionId: 'android-pr.yml', source: 'github' as const, repo: 'app-android', branchFilter: 'pr' as const, goal: 20 },
        { label: '[CI] Android Snapshot check', definitionId: '59514', source: 'ado' as const, branchFilter: 'pr' as const, goal: 20 },
        { label: '[CD] Android AppCenter Distribution', definitionId: '50255', source: 'ado' as const, branchFilter: 'main' as const, goal: 30 },
      ],
    },
    {
      title: 'iOS CI/CD Efficiency',
      metric: 'p50-duration' as const,
      goalLabel: 'CI 20m (7D P50 PR), CD 30m (7D P50 main)',
      items: [
        { label: '[CI] iOS PR', definitionId: 'ios-build-validation.yml', source: 'github' as const, repo: 'app-ios', branchFilter: 'pr' as const, goal: 20 },
        { label: '[CI] iOS PR Maestro Test', definitionId: 'ios-maestro-pr-test.yml', source: 'github' as const, repo: 'app-ios', branchFilter: 'pr' as const, goal: 20 },
        { label: '[CD] iOS AppCenter Distribution', definitionId: '50207', source: 'ado' as const, branchFilter: 'main' as const, goal: 30 },
      ],
    },
    {
      title: 'QE Reliability',
      metric: 'success-rate' as const,
      goalLabel: '80% (7D success rate on main branch)',
      items: [
        { label: 'Android Daily Maestro Test', definitionId: '64378', source: 'ado' as const, branchFilter: 'main' as const, goal: 80 },
        { label: 'iOS Daily Maestro Test', definitionId: '64401', source: 'ado' as const, branchFilter: 'main' as const, goal: 80 },
        { label: 'Android UT Flakey Detection', definitionId: '65011', source: 'ado' as const, branchFilter: 'main' as const, goal: 80 },
        { label: 'iOS UT Flakey Detection', definitionId: '64518', source: 'ado' as const, branchFilter: 'main' as const, goal: 80 },
        { label: 'Android Headspin Perf Test', definitionId: '62896', source: 'ado' as const, branchFilter: 'main' as const, goal: 80 },
        { label: 'iOS Headspin Perf Test', definitionId: '62737', source: 'ado' as const, branchFilter: 'main' as const, goal: 80 },
      ],
    },
  ],
}


type LayoutsByBreakpoint = { [key: string]: any[] }

function getIconForName(name: string) {
  if (name === 'iOS') {
    return (
      <svg style={{ opacity: 0.7, transform: 'translateY(-1px)' }} viewBox="0 0 384 512" width="16" height="12" fill="currentColor" aria-label="iOS">
        <path d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 52.3-11.4 69.5-34.3z"/>
      </svg>
    )
  }
  if (name === 'Android') {
    return (
      <svg style={{ opacity: 0.7 }} viewBox="0 0 576 512" width="16" height="16" fill="currentColor" aria-label="Android">
        <path d="M420.55,301.93a24,24,0,1,1,24-24,24,24,0,0,1-24,24m-265.1,0a24,24,0,1,1,24-24,24,24,0,0,1-24,24m273.7-144.48,47.94-83a10,10,0,1,0-17.36-10l-48.53,84.07a255.48,255.48,0,0,0-246.4,0l-48.53-84.07a10,10,0,1,0-17.36,10l47.94,83C66.57,204.4,0,298.46,0,407.17H576C576,298.46,509.43,204.4,429.15,157.45Z"/>
      </svg>
    )
  }
  return <span>{name}:</span>
}

/*
function normalizeLayoutsByHeight(layouts: LayoutsByBreakpoint): LayoutsByBreakpoint {
  const maxHeightById = new Map<string, number>()

  Object.values(layouts).forEach((items) => {
    if (!Array.isArray(items)) return
    items.forEach((item: any) => {
      if (!item || typeof item.i !== 'string') return
      const current = maxHeightById.get(item.i) ?? 0
      const h = typeof item.h === 'number' ? item.h : 0
      if (h > current) maxHeightById.set(item.i, h)
    })
  })

  const normalized: LayoutsByBreakpoint = {}

  Object.entries(layouts).forEach(([bp, items]) => {
    if (!Array.isArray(items)) {
      normalized[bp] = []
      return
    }
    normalized[bp] = items.map((item: any) => {
      if (!item || typeof item.i !== 'string') return item
      const maxH = maxHeightById.get(item.i)
      if (maxH == null) return item
      return { ...item, h: maxH }
    }) as Layout[]
  })

  return normalized
}
*/

async function sendAlertWebhook(url: string, payload: any, type?: string, icmConfig?: any, dashboardId?: string, alertConfig?: any): Promise<AlertHistoryEntry> {
  const timestamp = Date.now()
  try {
    const body: any = { webhookUrl: url, ...payload };
    if (type) body.alertType = type;
    if (icmConfig) body.icmConfig = icmConfig;
    if (dashboardId) body.dashboardId = dashboardId;
    if (alertConfig) body.alertConfig = alertConfig;

    const res = await fetch('/api/alerts/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!res.ok) {
      const text = await res.text().catch(() => '')
      // eslint-disable-next-line no-console
      console.error('Alert webhook backend error', res.status, res.statusText, text)
      // Save payload in history for debugging (truncated or full?) - let's save full as user requested "click to see payload"
      return { timestamp, success: false, status: res.status, error: `${res.statusText}: ${text}`.slice(0, 100), payload }
    }
    // Success: save payload too
    return { timestamp, success: true, status: res.status, payload }
  } catch (err: any) {
    // eslint-disable-next-line no-console
    console.error('Alert webhook network error', err)
    return { timestamp, success: false, status: 0, error: err?.message || 'Network Error', payload }
  }
}

function makeAlertCooldownKey(dashboardId: string, alert: PipelineAlertConfig): string {
  const branchPart = alert.branch ?? 'all'
  const cooldownPart = typeof alert.cooldownHours === 'number' ? String(alert.cooldownHours) : ''
  return `${dashboardId}::${alert.type}::${alert.threshold}::${branchPart}::${cooldownPart}::${alert.webhookUrl}`
}

function alertMatchesBranch(alert: PipelineAlertConfig, currentBranch: BranchFilter): boolean {
  const target = alert.branch ?? 'all'
  if (target === 'all') return true
  return target === currentBranch
}

function getAlertCooldownMs(alert: PipelineAlertConfig): number {
  const h = typeof alert.cooldownHours === 'number' && !Number.isNaN(alert.cooldownHours) && alert.cooldownHours > 0
    ? alert.cooldownHours
    : 0
  return h > 0 ? h * 60 * 60 * 1000 : 0
}

function formatSeconds(seconds: number | null): string {
  if (seconds == null || Number.isNaN(seconds)) return '—'
  const totalSeconds = Math.round(seconds)
  const s = totalSeconds % 60
  const totalMins = Math.floor(totalSeconds / 60)
  const m = totalMins % 60
  const h = Math.floor(totalMins / 60)

  const parts: string[] = []
  if (h > 0) parts.push(`${h}h`)
  if (m > 0 || h > 0) parts.push(`${m}m`)
  parts.push(`${s}s`)

  return parts.join(' ')
}


function statusColorClass(status: RunStatus): string {
  switch (status) {
    case 'queued':
      return 'status-dot-yellow'
    case 'running':
      return 'status-dot-blue'
    case 'completed':
      return 'status-dot-green'
    case 'failed':
      return 'status-dot-red'
    case 'canceled':
      return 'status-dot-gray'
    case 'other':
    default:
      return 'status-dot-gray'
  }
}






function addDashboardToLayouts(prev: LayoutsByBreakpoint, dashboard: PipelineDashboard): LayoutsByBreakpoint {
  const breakpoints = ['lg', 'md', 'sm', 'xs', 'xxs'] as const
  const next: LayoutsByBreakpoint = { ...prev }

  for (const bp of breakpoints) {
    const current = (prev[bp] || []) as any[]

    // If this breakpoint already has a layout for the dashboard (shouldn't normally happen), keep as-is
    if (current.some((l) => l.i === dashboard.id)) {
      next[bp] = current
      continue
    }

    const idx = current.length
    const nextY = current.length
      ? current.reduce((max, l) => Math.max(max, l.y + l.h), 0)
      : 0

    // Calculate valid X for this specific breakpoint's column count (avoid out-of-bounds crash)
    const cols = LAYOUT_COLS[bp]
    const validX = idx % cols

    const appended: any[] = [
      ...current,
      {
        i: dashboard.id,
        x: validX,
        y: nextY,
        w: 1,
        h: 12,
      },
    ]

    next[bp] = appended
  }

  return next
}

function removeDashboardFromLayouts(prev: LayoutsByBreakpoint, id: string): LayoutsByBreakpoint {
  const next: LayoutsByBreakpoint = {}

  Object.entries(prev).forEach(([breakpoint, layouts]) => {
    if (Array.isArray(layouts)) {
      next[breakpoint] = layouts.filter((l) => l.i !== id)
    }
  })

  return next
}

const STORAGE_KEYS = {
  MERGE_QUEUES: 'copilot-pipeline-dashboard-merge-queues',
  DASHBOARDS: 'copilot-pipeline-dashboard-items',
  STATS: 'copilot-pipeline-dashboard-stats',
  FETCH_TIMES: 'copilot-pipeline-dashboard-fetch-times',
  WINDOW_CONFIG: 'copilot-pipeline-dashboard-window',
  LAYOUTS: 'copilot-pipeline-dashboard-layouts',
  ALERT_COOLDOWNS: 'copilot-pipeline-dashboard-alert-cooldowns',
  BRANCH_FILTER: 'copilot-pipeline-dashboard-branch-filter',
}

function loadFromStorage<T>(key: string, defaultValue: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return defaultValue
    return JSON.parse(raw) as T
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('Failed to load from storage', key, e)
    return defaultValue
  }
}

function saveToStorage<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('Failed to save to storage', key, e)
  }
}

function App() {
  const [isAdmin, setIsAdmin] = useState(false)
  // Demo build (VITE_DEMO=true): show a one-time notice that all data is mock.
  const [showDemoNotice, setShowDemoNotice] = useState(() => import.meta.env.VITE_DEMO === 'true')
  const [userEmail, setUserEmail] = useState<string>('')
  const [showAdminModal, setShowAdminModal] = useState(false)
  const [adminModalClosing, setAdminModalClosing] = useState(false)
  const [selectedHistoryPayload, setSelectedHistoryPayload] = useState<any | null>(null)
  const [historyPayloadClosing, setHistoryPayloadClosing] = useState(false)
  const [adminEmails, setAdminEmails] = useState<string[]>([])
  const [rateLimitData, setRateLimitData] = useState<GitHubRateLimitResponse | null>(null)
  const [rateLimitError, setRateLimitError] = useState<boolean>(false)

  // GitHub App Auth Alert Modal state
  const [showAuthAlertModal, setShowAuthAlertModal] = useState(false)
  const [authAlertModalClosing, setAuthAlertModalClosing] = useState(false)
  const [authAlertConfig, setAuthAlertConfig] = useState<{
    enabled: boolean
    webhookUrl: string
    intervalMinutes: number | string
    source: string
    message: string
    link: string
  }>({ enabled: false, webhookUrl: '', intervalMinutes: 5, source: 'pipelines.example.com', message: '', link: '' })
  const [authAlertSaving, setAuthAlertSaving] = useState(false)
  const [authAlertTesting, setAuthAlertTesting] = useState(false)
  const [authAlertTestResult, setAuthAlertTestResult] = useState<{ ok: boolean; message: string; sentPayload?: any } | null>(null)
  const [authHealthStatus, setAuthHealthStatus] = useState<{ healthy: boolean; mode: string; error?: string; checkedAt?: string } | null>(null)
  const [authHealthLoading, setAuthHealthLoading] = useState(false)

  // Local alert mute state
  const [isLocalEnv, setIsLocalEnv] = useState(false)
  const [alertsMuted, setAlertsMuted] = useState(true)
  const [alertsMuteSaving, setAlertsMuteSaving] = useState(false)

  useEffect(() => {
    fetch('/api/auth/me')
      .then(res => res.json())
      .then(data => {
        setIsAdmin(!!data.isAdmin)
        setUserEmail(data.email || 'Anonymous')
      })
      .catch(err => console.error('Failed to check auth', err))

    fetch('/api/auth/admins')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) setAdminEmails(data)
      })
      .catch(err => console.error('Failed to fetch admins', err))

    fetch('/api/github/auth-alert-config')
      .then(r => r.json())
      .then(cfg => setAuthAlertConfig({
        enabled: cfg.enabled ?? false,
        webhookUrl: cfg.webhookUrl ?? '',
        intervalMinutes: cfg.intervalMinutes ?? 5,
        source: cfg.source ?? 'pipelines.example.com',
        message: cfg.message ?? '',
        link: cfg.link ?? ''
      }))
      .catch(() => {})

    // Fetch environment info (local vs production)
    fetch('/api/env')
      .then(r => r.json())
      .then(data => {
        setIsLocalEnv(!!data.isLocal)
        if (data.isLocal) {
          // Only fetch mute state if local
          fetch('/api/alert-mute')
            .then(r => r.json())
            .then(d => setAlertsMuted(!!d.muted))
            .catch(() => {})
        }
      })
      .catch(() => {})
  }, [])

  // Fetch GitHub rate limit data
  const fetchRateLimit = useCallback(async () => {
    try {
      const response = await fetch('/api/github/rate-limit')
      if (!response.ok) {
        console.error(`[RateLimit] Failed to fetch: ${response.status} ${response.statusText}`)
        throw new Error('Failed to fetch rate limit')
      }
      const data = await response.json()
      console.log('[RateLimit] Fetched data:', data)
      setRateLimitData(data)
      setRateLimitError(false)
    } catch (error) {
      console.error('[RateLimit] Error fetching GitHub rate limit:', error)
      setRateLimitError(true)
    }
  }, [])

  useEffect(() => {
    fetchRateLimit()
    const intervalId = setInterval(() => {
      fetchRateLimit()
    }, 60000) // Poll every 60 seconds
    return () => clearInterval(intervalId)
  }, [fetchRateLimit])

  const [mergeQueues, setMergeQueues] = useState<MergeQueueData[]>(() => loadFromStorage(STORAGE_KEYS.MERGE_QUEUES, [
    { name: 'iOS', url: 'https://github.com/contoso-mobile/app-ios/queue/main', count: 0, avgDuration: '-', mergeCount: '-', error: 'Loading...' },
    { name: 'Android', url: 'https://github.com/contoso-mobile/app-android/queue/main', count: 0, avgDuration: '-', mergeCount: '-', error: 'Loading...' }
  ]))

  // Replaced localStorage init with defaults for Backend Sync
  const [dashboards, setDashboards] = useState<PipelineDashboard[]>(() => loadFromStorage(STORAGE_KEYS.DASHBOARDS, []))
  // Remove LocalStorage initialization for stats - always start fresh and rely on server cache
  const [statsById, setStatsById] = useState<Record<string, PipelineStats | null>>({})
  const [loadingById, setLoadingById] = useState<Record<string, boolean>>({})
  const [errorById, setErrorById] = useState<Record<string, string | null>>({})
  const [, setLastAlertQueuedById] = useState<Record<string, number>>({})
  const [lastAlertAtById, setLastAlertAtById] = useState<Record<string, number>>({})
  const [, setLastQueueDurationById] = useState<Record<string, number>>({})

  const [windowConfig, setWindowConfig] = useState<{ mode: RecentWindowMode; value: number }>({ mode: 'days', value: 7 })
  const windowConfigRef = useRef(windowConfig)
  const [windowValueInput, setWindowValueInput] = useState<string>('7')

  // Update inputs when external config changes (e.g. from backend sync or save)
  useEffect(() => {
    setWindowValueInput(String(windowConfig.value))

    windowConfigRef.current = windowConfig
  }, [windowConfig])

  const [branchFilter, setBranchFilter] = useState<BranchFilter>('all')
  const branchFilterRef = useRef<BranchFilter>(branchFilter)

  // Keep ref in sync with state
  useEffect(() => {
    branchFilterRef.current = branchFilter
  }, [branchFilter])

  // Card filtering states
  const [cardFilterSource, setCardFilterSource] = useState<'all' | 'ado' | 'github'>('all')
  const [cardFilterType, setCardFilterType] = useState<'all' | 'standard' | 'efficiency'>('all')
  const [cardFilterTitle, setCardFilterTitle] = useState<string>('')
  const [filtersExpanded, setFiltersExpanded] = useState(false)
  const filterPanelRef = useRef<HTMLDivElement>(null)
  const [isPending, startTransition] = useTransition()

  // Close filter dropdown on click outside
  useEffect(() => {
    if (!filtersExpanded) return
    function handleClickOutside(e: MouseEvent) {
      if (filterPanelRef.current && !filterPanelRef.current.contains(e.target as Node)) {
        setFiltersExpanded(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [filtersExpanded])

  // Keep filters expanded when active filters exist
  const hasActiveFilter = cardFilterSource !== 'all' || cardFilterType !== 'all' || cardFilterTitle.trim()
  const showFilters = filtersExpanded || hasActiveFilter

  const [, setCurrentBreakpoint] = useState<string>('lg')
  const currentBreakpointRef = useRef<string>('lg')
  const [layouts, setLayouts] = useState<LayoutsByBreakpoint>(() => loadFromStorage(STORAGE_KEYS.LAYOUTS, {}))
  const previousFilteredCountRef = useRef<number>(0)
  const filterTransitionTimeRef = useRef<number>(0) // Timestamp when filter last changed
  const [isLayoutReady, setIsLayoutReady] = useState(false)
  const [alertCooldowns, setAlertCooldowns] = useState<Record<string, number>>(() => loadFromStorage(STORAGE_KEYS.ALERT_COOLDOWNS, {}))
  const alertCooldownsRef = useRef<Record<string, number>>({})

  // Update ref when state changes to keep them in sync, but protect newer/in-flight updates in Ref
  useEffect(() => {
    const nextRef = { ...alertCooldowns }
    const currentRef = alertCooldownsRef.current

    // If Ref has newer values (e.g. from in-flight fetchStats), keep them
    Object.keys(currentRef).forEach((key) => {
        if ((currentRef[key] || 0) > (nextRef[key] || 0)) {
            nextRef[key] = currentRef[key]
        }
    })

    alertCooldownsRef.current = nextRef
  }, [alertCooldowns])

  // Mark layout as ready after initial render to prevent flash
  useLayoutEffect(() => {
    const timer = setTimeout(() => {
      setIsLayoutReady(true)
    }, 200)
    return () => clearTimeout(timer)
  }, [])

  // Cache data to localStorage whenever it changes
  useEffect(() => {
    saveToStorage(STORAGE_KEYS.DASHBOARDS, dashboards)
  }, [dashboards])

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.LAYOUTS, layouts)
  }, [layouts])



  useEffect(() => {
    saveToStorage(STORAGE_KEYS.ALERT_COOLDOWNS, alertCooldowns)
  }, [alertCooldowns])

  // Removed saving BRANCH_FILTER to localStorage to ensure refresh defaults to 'all'

  // REMOVED: Client-side stats caching to LocalStorage
  // Now fully relying on server-side cache (30 minutes TTL)
  // This eliminates LocalStorage quota issues and ensures all users benefit from shared server cache

  useEffect(() => {
    saveToStorage(STORAGE_KEYS.MERGE_QUEUES, mergeQueues)
  }, [mergeQueues])

  // Enable Backend Sync
  const isConfigLoaded = useBackendSync(dashboards, setDashboards, layouts, setLayouts, windowConfig, alertCooldowns, setAlertCooldowns)


  // Use a Ref to store the latest fetch "timestamp" for each dashboard to prevent race conditions
  const latestFetchIdRef = useRef<Record<string, number>>({})

  // Track last successful network fetch to prevent rate limiting (10m threshold)
  // No longer loading from LocalStorage - relying on server cache
  const lastFetchTimeRef = useRef<Record<string, number>>({})

  // Store the full dataset (Branch='all') to allow fast local filtering
  // This is now only used for in-memory filtering, not for persistent cache
  const allStatsByIdRef = useRef<Record<string, PipelineStats>>({})

  // Sync input when config loads
  useEffect(() => {
    setWindowValueInput(String(windowConfig.value))
  }, [windowConfig.value])

  const [newDashboard, setNewDashboard] = useState<NewDashboardState>({
    open: false,
    name: '',
    definitionId: '',
    cardType: 'standard',
    source: 'ado',
  })
  const [newDashboardClosing, setNewDashboardClosing] = useState(false)

  const [alertManager, setAlertManager] = useState<{
    open: boolean
    targetId: string | null
  }>({
    open: false,
    targetId: null,
  })

  const [alertEditor, setAlertEditor] = useState<{
    type: AlertType
    threshold: string
    webhookUrl: string
    branch: BranchFilter
    cooldownHours: string
  }>({
    type: 'new-failure',
    threshold: '',
    webhookUrl: '',
    branch: 'all',
    cooldownHours: '',
  })

  const [isCreatingAlert, setIsCreatingAlert] = useState(false)

  // Inline editing state for alert owner fields: "dashboardId::alertIndex::field"
  const [editingOwnerField, setEditingOwnerField] = useState<string | null>(null)
  const [editingOwnerValue, setEditingOwnerValue] = useState('')

  const [dialogConfig, setDialogConfig] = useState<{
    isOpen: boolean
    title: string
    message: React.ReactNode
    confirmLabel?: string
    isDanger?: boolean
    hideCancel?: boolean
    onConfirm: () => void
  }>({
    isOpen: false,
    title: '',
    message: null,
    onConfirm: () => {},
  })

  const closeDialog = () => {
    setDialogConfig((prev) => ({ ...prev, isOpen: false }))
  }

  const [reportDialogOpen, setReportDialogOpen] = useState(false)
  const [reportData, setReportData] = useState<ReportData | null>(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [alertOverviewOpen, setAlertOverviewOpen] = useState(false)
  const alertOverviewWasOpenRef = useRef(false)

  const handleGenerateReport = async () => {
    setReportDialogOpen(true)
    setReportLoading(true)
    setReportData(null)
    try {
      const ghOrgUrl = 'https://github.com/contoso-mobile'

      const sections = await Promise.all(REPORT_CONFIG.sections.map(async (section) => {
        const items = await Promise.all(section.items.map(async (item) => {
          try {
            const isGitHub = item.source === 'github'
            const itemOrgUrl = isGitHub ? ghOrgUrl : ORG_URL
            const itemProject = isGitHub ? ((item as any).repo || 'app-ios') : PROJECT

            // Use same API endpoint and params as card frontend
            const params = new URLSearchParams({
              name: item.label,
              orgUrl: itemOrgUrl,
              project: itemProject,
              source: item.source,
              windowMode: 'days',
              windowValue: '14',
              branchFilter: 'all',
              cardType: 'efficiency',
            })
            const res = await fetch(`/api/pipelines/${encodeURIComponent(item.definitionId)}/runs?${params.toString()}`)
            if (!res.ok) throw new Error(await res.text())
            const rawStats = (await res.json()) as PipelineStats
            const allRuns = rawStats.rawRuns || []

            // Apply branch filter (same logic as card)
            let branchFilteredRuns = allRuns
            if (item.branchFilter === 'main') {
              branchFilteredRuns = allRuns.filter((r) =>
                r.sourceBranch === 'main' || r.sourceBranch === 'master' ||
                r.sourceBranch === 'refs/heads/main' || r.sourceBranch === 'refs/heads/master'
              )
            } else if (item.branchFilter === 'pr') {
              if (item.source === 'github') {
                branchFilteredRuns = allRuns.filter((r) => {
                  const b = r.sourceBranch || ''
                  const isMain = b === 'main' || b === 'master' || b === 'refs/heads/main' || b === 'refs/heads/master'
                  const isMergeQueue = b.includes('gh-readonly-queue') || b.includes('merge-queue')
                  return !isMain && !isMergeQueue
                })
              } else {
                branchFilteredRuns = allRuns.filter((r) =>
                  r.sourceBranch &&
                  (r.sourceBranch.includes('/pull/') || r.sourceBranch.includes('refs/pull/'))
                )
              }
            }

            // Apply 7-day window filter (same as filterRunsByWindow)
            const filteredRuns = filterRunsByWindow(branchFilteredRuns, { mode: 'days', value: 7 })

            // Compute stats using same function as card
            const stats = computeLocalStats(rawStats, filteredRuns)

            const { completed, failed } = stats.totals
            const runCount = completed + failed

            // Prepare time boundaries for WoW comparison
            const now = new Date()
            const msPerDay = 24 * 60 * 60 * 1000
            const cutoff7d = new Date(now.getTime() - (7 * msPerDay))
            const cutoff14d = new Date(now.getTime() - (14 * msPerDay))

            // Previous period runs (day -14 to day -7)
            const prevPeriodRuns = branchFilteredRuns.filter((r) => {
              const dStr = r.startTime || r.queueTime
              if (!dStr) return false
              const d = new Date(dStr)
              return !isNaN(d.getTime()) && d.getTime() >= cutoff14d.getTime() && d.getTime() < cutoff7d.getTime()
            })

            let value: number | null = null
            let prevValue: number | null = null
            let wow: number | null = null
            let meetsGoal = false

            if (section.metric === 'success-rate') {
              value = runCount > 0 ? parseFloat(((completed / runCount) * 100).toFixed(1)) : null
              meetsGoal = value !== null && value >= item.goal

              // Compute previous period success rate
              const prevStats = computeLocalStats(rawStats, prevPeriodRuns)
              const prevCompleted = prevStats.totals.completed
              const prevFailed = prevStats.totals.failed
              const prevRunCount = prevCompleted + prevFailed
              prevValue = prevRunCount > 0 ? parseFloat(((prevCompleted / prevRunCount) * 100).toFixed(1)) : null

              // WoW for success-rate: percentage point difference
              if (value !== null && prevValue !== null) {
                wow = parseFloat((value - prevValue).toFixed(1))
              }
            } else {
              // Helper to compute P50 duration for a set of runs within a time window
              const computeP50 = (runs: typeof branchFilteredRuns, periodStart: Date, periodEnd: Date): number | null => {
                const durations: number[] = []
                for (const r of runs) {
                  const res = (r.result || '').toLowerCase()
                  if (res !== 'succeeded' && res !== 'partiallysucceeded' && res !== 'success') continue

                  const dStr = r.startTime || r.queueTime
                  if (!dStr) continue
                  const d = new Date(dStr)
                  if (d < periodStart || d >= periodEnd) continue

                  const qT = r.queueTime ? new Date(r.queueTime) : null
                  const sT = r.startTime ? new Date(r.startTime) : null
                  const fT = r.finishTime ? new Date(r.finishTime) : null

                  let dur = 0
                  if (qT && fT && sT) {
                    const rawQueueDur = (sT.getTime() - qT.getTime()) / 1000
                    const isRetryGap = rawQueueDur > 4 * 60 * 60
                    if (isRetryGap) {
                      dur = (fT.getTime() - sT.getTime()) / 1000
                    } else {
                      dur = (fT.getTime() - qT.getTime()) / 1000
                    }
                  } else if (sT && fT) {
                    dur = (fT.getTime() - sT.getTime()) / 1000
                  }

                  if (dur > 0) durations.push(dur)
                }

                if (durations.length > 0) {
                  durations.sort((a, b) => a - b)
                  const idx = Math.ceil((50 / 100) * durations.length) - 1
                  return durations[Math.max(0, idx)]
                }
                return null
              }

              value = computeP50(branchFilteredRuns, cutoff7d, now)
              prevValue = computeP50(branchFilteredRuns, cutoff14d, cutoff7d)
              meetsGoal = value !== null && Math.round(value / 60) <= item.goal

              // WoW for duration: percentage change (use raw values before rounding)
              if (value !== null && prevValue !== null && prevValue > 0) {
                wow = parseFloat((((value - prevValue) / prevValue) * 100).toFixed(1))
              }

              // Round value to whole seconds for display (after WoW calculation)
              if (value !== null) value = Math.round(value)
            }

            // --- Compute 14-day daily trend data ---
            // Use local midnight boundaries so each bucket aligns to a calendar day
            const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()) // midnight today
            const trendData: ReportTrendPoint[] = []
            for (let dayOffset = 13; dayOffset >= 0; dayOffset--) {
              const dayStart = new Date(today.getTime() - dayOffset * msPerDay)
              const dayEnd = new Date(dayStart.getTime() + msPerDay)
              const dateStr = `${dayStart.getFullYear()}-${String(dayStart.getMonth() + 1).padStart(2, '0')}-${String(dayStart.getDate()).padStart(2, '0')}`

              // Get runs for this day
              const dayRuns = branchFilteredRuns.filter((r) => {
                const dStr = r.startTime || r.queueTime
                if (!dStr) return false
                const d = new Date(dStr)
                return !isNaN(d.getTime()) && d.getTime() >= dayStart.getTime() && d.getTime() < dayEnd.getTime()
              })

              if (section.metric === 'success-rate') {
                // Count directly from run results to avoid missing canceled/other terminal runs
                let dayCompleted = 0
                let dayFailed = 0
                for (const r of dayRuns) {
                  const state = (r.state || r.status || '').toLowerCase()
                  const result = (r.result || '').toLowerCase()
                  if (state === 'completed') {
                    if (['succeeded', 'partiallysucceeded', 'success'].includes(result)) dayCompleted++
                    else if (['failed', 'failure', 'timed_out'].includes(result)) dayFailed++
                    // canceled runs are intentionally excluded from success-rate calculation
                  }
                }
                const dayTotal = dayCompleted + dayFailed
                const dayValue = dayTotal > 0 ? parseFloat(((dayCompleted / dayTotal) * 100).toFixed(1)) : null
                trendData.push({
                  date: dateStr,
                  value: dayValue,
                })
              } else {
                // P50 duration for the day — include all completed runs (succeeded + failed)
                const durations: number[] = []
                for (const r of dayRuns) {
                  const state = (r.state || r.status || '').toLowerCase()
                  const result = (r.result || '').toLowerCase()
                  // Include succeeded, partiallysucceeded, and failed runs for duration trend
                  if (state !== 'completed') continue
                  if (!['succeeded', 'partiallysucceeded', 'success', 'failed', 'failure', 'timed_out'].includes(result)) continue

                  const qT = r.queueTime ? new Date(r.queueTime) : null
                  const sT = r.startTime ? new Date(r.startTime) : null
                  const fT = r.finishTime ? new Date(r.finishTime) : null

                  let dur = 0
                  if (qT && fT && sT) {
                    const rawQueueDur = (sT.getTime() - qT.getTime()) / 1000
                    const isRetryGap = rawQueueDur > 4 * 60 * 60
                    if (isRetryGap) {
                      dur = (fT.getTime() - sT.getTime()) / 1000
                    } else {
                      dur = (fT.getTime() - qT.getTime()) / 1000
                    }
                  } else if (sT && fT) {
                    dur = (fT.getTime() - sT.getTime()) / 1000
                  }

                  if (dur > 0) durations.push(dur)
                }

                if (durations.length > 0) {
                  durations.sort((a, b) => a - b)
                  const idx = Math.ceil((50 / 100) * durations.length) - 1
                  const p50Val = durations[Math.max(0, idx)]
                  trendData.push({ date: dateStr, value: p50Val })
                } else {
                  trendData.push({ date: dateStr, value: null })
                }
              }
            }

            // Trim leading consecutive days with no data
            while (trendData.length > 0 && trendData[0].value === null) {
              trendData.shift()
            }

            return {
              label: item.label,
              source: item.source,
              value,
              prevValue,
              wow,
              goal: item.goal,
              meetsGoal,
              runCount,
              error: null as string | null,
              url: rawStats.pipelineUrl || null,
              trendData,
            }
          } catch (err: any) {
            console.error(`[Report] Error fetching ${item.label}:`, err.message)
            return {
              label: item.label,
              source: item.source,
              value: null as number | null,
              prevValue: null as number | null,
              wow: null as number | null,
              goal: item.goal,
              meetsGoal: false,
              runCount: 0,
              error: err.message,
              url: null,
              trendData: [] as ReportTrendPoint[],
            }
          }
        }))

        // Treat N/A (no data, no error) as passing — only real failures or errors break the section
        const overallMeetsGoal = items.every(i => i.meetsGoal || (i.value === null && !i.error))
        return {
          title: section.title,
          goalLabel: section.goalLabel,
          description: '',
          metric: section.metric,
          overallMeetsGoal,
          items,
        }
      }))

      setReportData({
        generatedAt: new Date().toISOString(),
        sections,
      })
    } catch (err) {
      console.error('Failed to generate report:', err)
    } finally {
      setReportLoading(false)
    }
  }

  const openDialog = (
    title: string,
    message: React.ReactNode,
    onConfirm: () => void,
    isDanger = false,
    confirmLabel = 'Confirm',
    hideCancel = false,
  ) => {
    setDialogConfig({
      isOpen: true,
      title,
      message,
      onConfirm: () => {
        onConfirm()
        closeDialog()
      },
      isDanger,
      confirmLabel,
      hideCancel,
    })
  }

  const openPermissionDeniedDialog = () => {
    openDialog(
      'Permission Denied',
      <div style={{ textAlign: 'center', color: '#cbd5e1' }}>
        <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🔒</div>
        <p>Only administrators can perform this action.</p>
        <p style={{ fontSize: '0.9rem', color: '#94a3b8', marginTop: '0.5rem' }}>
          Contact an admin if you need to make changes.
        </p>
      </div>,
      () => {},
      false,
      'OK',
      true,
    )
  }

  const activeAlertDashboard = useMemo(
    () => (alertManager.targetId ? dashboards.find((d) => d.id === alertManager.targetId) ?? null : null),
    [dashboards, alertManager.targetId],
  )

  const activeAlerts = useMemo(() => {
    if (!activeAlertDashboard) return []
    const alertsArray = Array.isArray(activeAlertDashboard.alerts) ? activeAlertDashboard.alerts : []
    const singleAlert = (activeAlertDashboard as any).alert as PipelineAlertConfig | undefined
    if (alertsArray.length) return alertsArray
    return singleAlert ? [singleAlert] : []
  }, [activeAlertDashboard])

  const alertSampleReason = useMemo(() => {
    if (alertEditor.type === 'queue-duration') {
      const minutes = alertEditor.threshold || '<minutes>'
      return `Queue duration > ${minutes} minutes`
    }
    if (alertEditor.type === 'run-duration') {
      const minutes = alertEditor.threshold || '<minutes>'
      return `Run duration > ${minutes} minutes`
    }
    const count = alertEditor.threshold || '<count>'
    return `Queue count > ${count}`
  }, [alertEditor.type, alertEditor.threshold])

  useEffect(() => {
    async function fetchQueues() {
      try {
        const res = await fetch('/api/merge-queues')
        if (res.ok) {
          const data = await res.json()
          setMergeQueues(data)
        }
      } catch (err) {
        console.error('Failed to fetch merge queues', err)
      }
    }

    fetchQueues()
    const interval = setInterval(fetchQueues, 30000)
    return () => clearInterval(interval)
  }, [])

  useEffect(() => {
    if (alertManager.open) {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth
      document.body.style.overflow = 'hidden'
      if (scrollbarWidth > 0) {
        document.body.style.paddingRight = `${scrollbarWidth}px`
      }
    } else {
      document.body.style.overflow = ''
      document.body.style.paddingRight = ''
    }
    return () => {
      document.body.style.overflow = ''
      document.body.style.paddingRight = ''
    }
  }, [alertManager.open])

  // Sync stats from storage to Ref on mount to allow "cache-first" loading
  // NOTE: Initialization is now handled synchronously in the render body (above) to prevent blink.
  // We keep this useEffect only for logging or side effects if needed, but currently it's redundant for the Ref population.
  // Removed old async init logic.

  const fetchStats = useCallback(
    async (d: PipelineDashboard, forceRefresh = false, fetchInBackground = false) => {
      // Generate a unique ID for this fetch request
      const thisFetchId = Date.now()
      latestFetchIdRef.current[d.id] = thisFetchId

      let data: PipelineStats | null = null
      let usedLocal = false

      // Read current branch filter from ref to get the latest value
      const currentBranchFilter = branchFilterRef.current

      // Only use in-memory cache for branch filtering (same session)
      // This allows quick switching between branches without network requests
      if (
        !forceRefresh &&
        allStatsByIdRef.current[d.id] &&
        allStatsByIdRef.current[d.id].rawRuns &&
        allStatsByIdRef.current[d.id].rawRuns!.length > 0
      ) {
        try {
          const baseStats = allStatsByIdRef.current[d.id]
          let filteredRuns = baseStats.rawRuns || []

          // Apply branch filter (skip for 'all' - use full dataset)
          if (currentBranchFilter === 'main') {
            filteredRuns = filteredRuns.filter(
              (r) =>
                r.sourceBranch === 'main' ||
                r.sourceBranch === 'master' ||
                r.sourceBranch === 'refs/heads/main' ||
                r.sourceBranch === 'refs/heads/master',
            )
          } else if (currentBranchFilter === 'merge-queue') {
            filteredRuns = filteredRuns.filter(
              (r) =>
                r.sourceBranch &&
                (r.sourceBranch.includes('gh-readonly-queue') || r.sourceBranch.includes('merge-queue')),
            )
          } else if (currentBranchFilter === 'pr') {
            const derivedSource = d.source || (d.orgUrl && d.orgUrl.includes('github.com') ? 'github' : 'ado')
            if (derivedSource === 'github') {
              filteredRuns = filteredRuns.filter((r) => {
                const b = r.sourceBranch || ''
                const isMain =
                  b === 'main' ||
                  b === 'master' ||
                  b === 'refs/heads/main' ||
                  b === 'refs/heads/master'
                const isMergeQueue =
                  b.includes('gh-readonly-queue') || b.includes('merge-queue')
                return !isMain && !isMergeQueue
              })
            } else {
              filteredRuns = filteredRuns.filter(
                (r) =>
                  r.sourceBranch &&
                  (r.sourceBranch.includes('/pull/') || r.sourceBranch.includes('refs/pull/')),
              )
            }
          }

          // Filter runs for window
          const config = windowConfigRef.current
          const needsFullHistory = d.cardType === 'efficiency' || d.cardType === 'stage-breakdown'
          const runsForStats = needsFullHistory ? filteredRuns : filterRunsByWindow(filteredRuns, config)

          data = computeLocalStats(baseStats, runsForStats)
          usedLocal = true
          console.log(`[FetchStats] Used in-memory cache for ${d.name} (${currentBranchFilter})`)
        } catch (e) {
          console.warn(`[FetchStats] Failed to use in-memory cache for ${d.name}`, e)
          // Fallback to network
        }
      }

      // 2. Network Fetch (if local cache not available or failed, or explicit background refresh)
      let shouldFetch = !data || fetchInBackground || forceRefresh

      console.log(`[FetchStats][${d.name}] Decision: usedLocal=${usedLocal}, dataPresent=${!!data}, fetchInBackground=${fetchInBackground}, forceRefresh=${forceRefresh}, shouldFetch=${shouldFetch}`)

      // Rate Limit Protection: 5 Minute Debounce for Background Fetches
      // Only skip if we already have data to show (data is not null) AND it's a background update and NOT a forced user refresh.
      if (fetchInBackground && data && !forceRefresh) {
          const lastFetch = lastFetchTimeRef.current[d.id] || 0
          const now = Date.now()
          if (now - lastFetch < 5 * 60 * 1000) {
              console.log(`[FetchStats] Skipping background refresh for ${d.name} (Last fetch: ${new Date(lastFetch).toISOString()} < 5m ago).`)
              shouldFetch = false
          }
      }

      if (shouldFetch) {
        console.log(`[FetchStats][${d.name}] Starting fetch. usedLocal=${usedLocal}, forceRefresh=${forceRefresh}, fetchInBackground=${fetchInBackground}`)

        // Optimize Loading State:
        // Only set loading state if:
        // 1. We are forcing a refresh (User action)
        // 2. We are doing a regular fetch (NOT background) AND we don't have local data ready.
        // For background fetches (automatic maintenance), we suppress the loading spinner
        // to prevent the UI from blinking "empty" or "refreshing" when data is already visible.
        const showLoadingSpinner = forceRefresh || (!fetchInBackground && (!data || !usedLocal));

        if (showLoadingSpinner) {
             setLoadingById((prev) => ({ ...prev, [d.id]: true }))
        }
        setErrorById((prev) => ({ ...prev, [d.id]: null }))

        // Reduced from 600ms to 200ms for faster UI response
        // This prevents flicker while not delaying refresh feedback excessively
        const MIN_LOADING_TIME_MS = 200;

        try {
          const config = windowConfigRef.current
          // Determine Source (ADO vs GitHub)
          const derivedSource =
            d.source || (d.orgUrl && d.orgUrl.includes('github.com') ? 'github' : 'ado')

          // Always fetch 14 days for cache consistency
          // Always fetch 'all' branches to enable client-side branch filtering without re-fetching
          const params = new URLSearchParams({
            name: d.name,
            orgUrl: d.orgUrl || ORG_URL,
            project: d.project || PROJECT,
            source: derivedSource,
            windowMode: 'days',
            windowValue: '14',
            branchFilter: 'all', // Always fetch all branches for client-side filtering
            cardType: d.cardType || 'standard',
            includeStages: (d.cardType === 'stage-breakdown' || d.cardType === 'efficiency').toString(),
          })

          const headers: Record<string, string> = {
            // ... any existing headers
          }
          if (forceRefresh) {
             headers['Cache-Control'] = 'no-cache'
          }

          const fetchPromise = fetch(`/api/pipelines/${encodeURIComponent(d.definitionId)}/runs?${params.toString()}`, {
            cache: 'no-store',
            headers
          })

          // Wait for both the fetch AND the minimum delay
          const [res] = await Promise.all([
              fetchPromise,
              new Promise(r => setTimeout(r, MIN_LOADING_TIME_MS))
          ]);

          // Check race condition
          if (latestFetchIdRef.current[d.id] !== thisFetchId) {
            return
          }

          if (!res.ok) {
            const text = await res.text()
            throw new Error(text || res.statusText)
          }
          const rawData = (await res.json()) as PipelineStats

          // Always cache the full dataset (all branches) for client-side filtering
          allStatsByIdRef.current[d.id] = rawData

          // Mark successful fetch
          lastFetchTimeRef.current[d.id] = Date.now()

          // Apply branch filter first (use current branch filter from ref)
          let branchFilteredRuns = rawData.rawRuns || []
          if (currentBranchFilter === 'main') {
            branchFilteredRuns = branchFilteredRuns.filter(
              (r) =>
                r.sourceBranch === 'main' ||
                r.sourceBranch === 'master' ||
                r.sourceBranch === 'refs/heads/main' ||
                r.sourceBranch === 'refs/heads/master',
            )
          } else if (currentBranchFilter === 'merge-queue') {
            branchFilteredRuns = branchFilteredRuns.filter(
              (r) =>
                r.sourceBranch &&
                (r.sourceBranch.includes('gh-readonly-queue') || r.sourceBranch.includes('merge-queue')),
            )
          } else if (currentBranchFilter === 'pr') {
            const derivedSource = d.source || (d.orgUrl && d.orgUrl.includes('github.com') ? 'github' : 'ado')
            if (derivedSource === 'github') {
              branchFilteredRuns = branchFilteredRuns.filter((r) => {
                const b = r.sourceBranch || ''
                const isMain =
                  b === 'main' ||
                  b === 'master' ||
                  b === 'refs/heads/main' ||
                  b === 'refs/heads/master'
                const isMergeQueue =
                  b.includes('gh-readonly-queue') || b.includes('merge-queue')
                return !isMain && !isMergeQueue
              })
            } else {
              branchFilteredRuns = branchFilteredRuns.filter(
                (r) =>
                  r.sourceBranch &&
                  (r.sourceBranch.includes('/pull/') || r.sourceBranch.includes('refs/pull/')),
              )
            }
          }

          // Then filter by time window
          // For efficiency cards, keep full 14-day history to enable trend calculation (need 2x window for comparison)
          const needsFullHistory = d.cardType === 'efficiency' || d.cardType === 'stage-breakdown'
          const filteredRuns = needsFullHistory
            ? branchFilteredRuns
            : filterRunsByWindow(branchFilteredRuns, config)

          console.log(`[FetchStats] Network fetch completed. Cached ${rawData.rawRuns?.length} runs (all branches). After branch filter (${currentBranchFilter}): ${branchFilteredRuns.length} runs. ${needsFullHistory ? 'Keeping full history' : `Filtered to ${filteredRuns.length} runs`} for ${d.cardType} card (Window=${config.value}).`);

          data = computeLocalStats(rawData, filteredRuns)
        } catch (err: any) {
          if (latestFetchIdRef.current[d.id] !== thisFetchId) {
            return
          }
          // Only update error state if we were showing loading (i.e. not background)
          // or if we have no data at all
          const shouldShowError = !usedLocal || forceRefresh || fetchInBackground;
          if (shouldShowError) {
             console.error(`[FetchStats] Failed to fetch data for ${d.name}`, err)
             // Only show error in UI if we don't have ANY data or if explicit refresh failed
             if (!usedLocal || forceRefresh) {
                 setErrorById((prev) => ({ ...prev, [d.id]: err?.message || 'Failed to load' }))
                 setLoadingById((prev) => ({ ...prev, [d.id]: false }))
             }
             // Be careful: If we were showing a spinner for a background fetch (where we had no data),
             // we need to clear it.
             if(showLoadingSpinner && fetchInBackground && !usedLocal) {
                 setLoadingById((prev) => ({ ...prev, [d.id]: false }))
             }
          }
          // If background refresh fails, we just keep showing the stale data silently
          // UNLESS the stale data is significantly different from what we expect (e.g. empty)
          // But here we can't easily know.
          // Let's at least log it to console so user might see if they open devtools
          console.error(`[FetchStats] Background refresh failed for ${d.name}`, err)
          // Always clear loading on error if it was set
          // Critical: Check if this fetch is still the latest before clearing state
          if (latestFetchIdRef.current[d.id] === thisFetchId) {
             setLoadingById((prev) => ({ ...prev, [d.id]: false }))
          }
          return
        } finally {
          // CRITICAL FIX: Always clear loading state for this card if it was set,
          // regardless of race conditions. This prevents stuck "Refreshing..." states.
          // Only check if this fetch initiated the loading state (i.e., showLoadingSpinner was true)
          if (showLoadingSpinner) {
            setLoadingById((prev) => {
              // Only clear if still loading (prevents clearing a newer request's loading state)
              if (prev[d.id]) {
                return { ...prev, [d.id]: false }
              }
              return prev
            })
          }
        }
      } else {
        // If used local cache, check race condition
         if (latestFetchIdRef.current[d.id] !== thisFetchId) {
            return
         }
         // Ensure loading state is cleared when using local cache,
         // in case we switched while a network fetch was in initiated
         setLoadingById((prev) => ({ ...prev, [d.id]: false }))
      }

      // 3. Process Data & Alerts (Shared Logic)
      if (data) {
        setStatsById((prev) => ({ ...prev, [d.id]: data! }))

        const alertsArray = Array.isArray(d.alerts) ? d.alerts : []
        const legacyAlert = (d as any).alert as PipelineAlertConfig | undefined
        const allAlerts: PipelineAlertConfig[] = alertsArray.length ? alertsArray : legacyAlert ? [legacyAlert] : []

        if (ENABLE_CLIENT_ALERTS && allAlerts.length && data.totals) {
          const queued = data.totals.queued ?? 0
          const maxQueuedWaitSeconds = data.averages?.maxQueuedWaitSeconds ?? null
          const now = Date.now()

          const countAlerts = allAlerts.filter(
            (a) =>
              (a.type === 'queue-count' || a.type === 'significant-queuing') &&
              a.threshold > 0 &&
              a.webhookUrl &&
              alertMatchesBranch(a, currentBranchFilter),
          )
          const durationAlerts = allAlerts.filter(
            (a) =>
              a.type === 'queue-duration' &&
              a.threshold > 0 &&
              a.webhookUrl &&
              alertMatchesBranch(a, currentBranchFilter),
          )

          if (countAlerts.length) {
            setLastAlertQueuedById((prev) => {
              const lastQueued = prev[d.id] ?? 0

              // Use ref for immediate check to prevent double-firing in rapid succession
              const cooldowns = alertCooldownsRef.current

              const alertsToActuallyFire: PipelineAlertConfig[] = []
              const updatedTimes: Record<string, number> = {}

              countAlerts.forEach((alert) => {
                if (!(queued > alert.threshold && lastQueued <= alert.threshold)) {
                  return
                }

                const key = makeAlertCooldownKey(d.id, alert)
                const lastAtFromState = lastAlertAtById[key] ?? 0
                const lastAtFromStorage = cooldowns[key] ?? 0
                const lastAtForAlert = Math.max(lastAtFromState, lastAtFromStorage)
                const cooldownMs = getAlertCooldownMs(alert)
                const hasCooldown = cooldownMs > 0
                const withinCooldown = hasCooldown && lastAtForAlert && now - lastAtForAlert < cooldownMs
                if (withinCooldown) return

                alertsToActuallyFire.push(alert)
                updatedTimes[key] = now
                // Update ref IMMEDIATELY so any concurrent checks see this alert as fired
                cooldowns[key] = now
              })

              if (alertsToActuallyFire.length) {
                alertsToActuallyFire.forEach(async (alert) => {
                  const reason = `Queue count > ${alert.threshold}`
                  const entry = await sendAlertWebhook(alert.webhookUrl, {
                    link: data!.pipelineUrl,
                    pipeline: d.name,
                    reason,
                  })
                  setDashboards((prev) =>
                    prev.map((p) => {
                      if (p.id !== d.id) return p
                      const newAlerts = (p.alerts || []).map((a) => {
                        if (isSameAlert(a, alert)) {
                          return { ...a, history: [...(a.history || []), entry].slice(-50) }
                        }
                        return a
                      })
                      return { ...p, alerts: newAlerts }
                    }),
                  )
                })

                if (Object.keys(updatedTimes).length) {
                  setLastAlertAtById((prevTimes) => ({ ...prevTimes, ...updatedTimes }))
                  setAlertCooldowns((prev) => ({ ...prev, ...updatedTimes }))
                }
              }

              return { ...prev, [d.id]: queued }
            })
          }

          if (durationAlerts.length && maxQueuedWaitSeconds != null) {
            setLastQueueDurationById((prev) => {
              const lastDurationSeconds = prev[d.id] ?? 0

              // Use ref for immediate check
              const cooldowns = alertCooldownsRef.current

              const alertsToActuallyFire: PipelineAlertConfig[] = []
              const updatedTimes: Record<string, number> = {}

              durationAlerts.forEach((alert) => {
                const thresholdSeconds = alert.threshold * 60
                if (!(maxQueuedWaitSeconds! > thresholdSeconds && lastDurationSeconds <= thresholdSeconds)) {
                  return
                }

                const key = makeAlertCooldownKey(d.id, alert)
                const lastAtFromState = lastAlertAtById[key] ?? 0
                const lastAtFromStorage = cooldowns[key] ?? 0
                const lastAtForAlert = Math.max(lastAtFromState, lastAtFromStorage)
                const cooldownMs = getAlertCooldownMs(alert)
                const hasCooldown = cooldownMs > 0
                const withinCooldown = hasCooldown && lastAtForAlert && now - lastAtForAlert < cooldownMs
                if (withinCooldown) return

                alertsToActuallyFire.push(alert)
                updatedTimes[key] = now
                // Update ref IMMEDIATELY
                cooldowns[key] = now
              })

              if (alertsToActuallyFire.length) {
                alertsToActuallyFire.forEach(async (alert) => {
                  const minutes = alert.threshold
                  const reason = `Queue duration > ${minutes} minutes`
                  const runLink =
                    data!.longestQueuedRunUrl || data!.latestRunUrl || data!.pipelineUrl
                  const entry = await sendAlertWebhook(alert.webhookUrl, {
                    link: runLink,
                    pipeline: d.name,
                    reason,
                  })
                  setDashboards((prev) =>
                    prev.map((p) => {
                      if (p.id !== d.id) return p
                      const newAlerts = (p.alerts || []).map((a) => {
                        if (isSameAlert(a, alert)) {
                          return { ...a, history: [...(a.history || []), entry].slice(-50) }
                        }
                        return a
                      })
                      return { ...p, alerts: newAlerts }
                    }),
                  )
                })

                if (Object.keys(updatedTimes).length) {
                  setLastAlertAtById((prevTimes) => ({ ...prevTimes, ...updatedTimes }))
                  setAlertCooldowns((prev) => ({ ...prev, ...updatedTimes }))
                }
              }

              return { ...prev, [d.id]: maxQueuedWaitSeconds }
            })
          }

          // 4. Failure Alerts (New & Consecutive)
          const failureAlerts = allAlerts.filter(
            (a) =>
              (a.type === 'new-failure' || a.type === 'consecutive-failure') &&
              a.webhookUrl &&
              (currentBranchFilter === 'all' || !a.branch || a.branch === currentBranchFilter),
          )

          if (failureAlerts.length && data.rawRuns && data.rawRuns.length > 0) {
            const cooldowns = alertCooldownsRef.current
            const alertsToActuallyFire: { config: PipelineAlertConfig; reason: string; link: string; headBranch?: string; consecutiveCount?: number }[] = []
            const updatedTimes: Record<string, number> = {}

            failureAlerts.forEach((alert) => {
              // console.log(`[Alert Debug] Checking ${alert.type} for ${d.name}, Branch=${alert.branch || 'all'}`);
              let relevantRuns = data!.rawRuns || []
              if (alert.branch && alert.branch !== 'all') {
                const suffix = '/' + alert.branch
                relevantRuns = relevantRuns.filter(
                  (r) =>
                    r.sourceBranch === alert.branch ||
                    r.sourceBranch === 'refs/heads/' + alert.branch ||
                    r.sourceBranch?.endsWith(suffix),
                )
              }

              if (relevantRuns.length === 0) return

              // WORKAROUND: Force a unique key for debug/test purposes if needed.
              // Normally: makeAlertCooldownKey(d.id, alert)
              // If you delete/re-add and it persists, it's because UUIDs or params match.
              const key = makeAlertCooldownKey(d.id, alert)
              const lastAtFromState = lastAlertAtById[key] ?? 0
              const lastAtFromStorage = cooldowns[key] ?? 0
              // For 'new-failure', this represents the LAST REPORTED Run ID (strictly increasing).
              // For others, it's a Timestamp.
              // DEBUG-ONLY: Force lastValue to 0 to test reporting immediately.
              // const lastValue = 0;
              const lastValue = Math.max(lastAtFromState, lastAtFromStorage)

              let shouldFire = false
              let reason = ''
              let targetRun = relevantRuns[0] // Default target (latest)
              let consecutiveCountForAlert = 1

              if (alert.type === 'new-failure') {
                 // Logic:
                 // 1. Take latest 50 runs (Server now guarantees min 50 raw runs) to handle peak traffic
                 const recentRuns = relevantRuns.slice(0, 50);
                 // 2. Filter for failed runs (Support both 'failed' and 'failure' keywords)
                 const failedRuns = recentRuns.filter(r => r.result === 'failed' || r.result === 'failure');
                 // 3. Sort by ID ascending (old -> new) to report earliest unreported first
                 failedRuns.sort((a, b) => a.id - b.id);

                 // 4. Find first run that hasn't been reported yet (ID > lastValue)
                 const nextUnreportedFailure = failedRuns.find(r => r.id > lastValue);

                 if (nextUnreportedFailure) {
                    shouldFire = true
                    targetRun = nextUnreportedFailure
                    reason = `New failure detected on ${targetRun.sourceBranch || 'unknown branch'} (Run ${targetRun.id})`

                    // Calculate consecutive failures specifically for this target run (backwards in time)
                    let specificConsecutiveCount = 1; // Start with 1 (the current failure itself)
                    // Find index of targetRun in the full list
                    const targetIndex = relevantRuns.findIndex(r => r.id === targetRun.id);
                    if (targetIndex !== -1) {
                         // Iterate from targetRun onwards (older runs) to next one
                         for (let i = targetIndex + 1; i < relevantRuns.length; i++) {
                             const r = relevantRuns[i];
                             if (r.result === 'failed' || r.result === 'failure') {
                                 specificConsecutiveCount++;
                             } else {
                                 break;
                             }
                         }
                    }
                    consecutiveCountForAlert = specificConsecutiveCount;
                 }
              } else if (alert.type === 'consecutive-failure') {
                // Keep consecutive failure logic using latest runs
                let actualConsecutiveCount = 0
                for (const r of relevantRuns) {
                    if (r.result === 'failed') actualConsecutiveCount++;
                    else break;
                }
                consecutiveCountForAlert = actualConsecutiveCount

                const threshold = alert.threshold || 3
                if (actualConsecutiveCount >= threshold) {
                    // Check time-based cooldown
                    const cooldownMs = getAlertCooldownMs(alert)
                    const hasCooldown = cooldownMs > 0
                    // If no cooldown is configured for consecutive-failure, default to 1 hour to prevent spamming every poll
                    // unless explicitly set to 0 (which means "alert every time", though rare).
                    // Actually, let's respect the config. If hasCooldown is false (0), it fires every time.
                    const withinCooldown = hasCooldown && lastValue && Date.now() - lastValue < cooldownMs

                    if (!withinCooldown) {
                        shouldFire = true
                        reason = `${actualConsecutiveCount} consecutive failures on ${alert.branch || 'any branch'}`
                    }
                }
              }

              if (!shouldFire) return

              alertsToActuallyFire.push({
                config: alert,
                reason,
                link: targetRun?.url || data!.pipelineUrl,
                headBranch: targetRun?.sourceBranch?.replace('refs/heads/', '') || alert.branch || 'unknown',
                consecutiveCount: consecutiveCountForAlert // Always pass the count, even for new-failure if we calculated it
              })

              // For new-failure, save the Run ID. For others, save the current Timestamp.
              const newValue = alert.type === 'new-failure' && targetRun ? targetRun.id : Date.now()
              updatedTimes[key] = newValue
              cooldowns[key] = newValue

              // Also store run info for history (map key -> run info) to use below?
              // The loop below iterates over alertsToActuallyFire, which has the data.
              // BUT we need to save updatedTimes... yes done above.
            })

            // Process alerts sequentially with a small delay to prevent rate limiting (429)
            if (alertsToActuallyFire.length) {
              // Sort by ID if possible to send in chronological order?
              // They might be from different alerts types, but generally order doesn't matter too much
              // as long as we don't spam.

              for (const item of alertsToActuallyFire) {
                // Construct enhanced payload for failure alerts
                const isGHA = d.source === 'github' || (d.orgUrl && d.orgUrl.includes('github.com'));

                // Try to infer repository name from orgUrl (e.g. https://github.com/owner/repo)
                let repository = d.project || d.name; // Fallback
                if (isGHA && d.orgUrl) {
                    const match = d.orgUrl.match(/github\.com\/([^\/]+\/[^\/]+)/);
                    if (match) repository = match[1];
                }

                const isFailureType = item.config.type === 'new-failure' || item.config.type === 'consecutive-failure';
                const payload = {
                  ...(isFailureType ? {} : {
                      link: item.link,
                      pipeline: d.name,
                      reason: item.reason
                  }),
                  // Standard fields above, enhanced fields below
                  ...(isFailureType ? {
                      backup_owner: item.config.backupOwner || '',
                      html_url: item.link, // The failed run URL
                      platform: (item.link || '').toLowerCase().includes('ios') ? 'iOS' : 'Android',
                      workflow_name: d.name,
                      primary_owner: item.config.primaryOwner || '',
                      consecutive_failures: String(item.consecutiveCount || 1),
                      head_branch: item.headBranch || 'unknown',
                      repository: repository,
                      conclusion: 'failure', // Hardcoded as we only alert on failure here
                      emoji: (item.link || '').toLowerCase().includes('ios') ? ":ios:" : ":android:"
                  } : {})
                };


                try {
                    const entry = await sendAlertWebhook(item.config.webhookUrl, payload as any)

                    // Enhance entry history with run metadata
                    if (item.link) {
                      const match = item.link.match(/\/runs\/(\d+)/);
                      if (match) {
                        entry.runNumber = parseInt(match[1], 10);
                        entry.runLink = item.link;
                      }
                    }
                    entry.payload = payload;

                    setDashboards((prev) =>
                      prev.map((p) => {
                        if (p.id !== d.id) return p
                        const newAlerts = (p.alerts || []).map((a) => {
                          if (isSameAlert(a, item.config)) {
                            return { ...a, history: [...(a.history || []), entry].slice(-50) }
                          }
                          return a
                        })
                        return { ...p, alerts: newAlerts }
                      }),
                    )
                } catch (e) {
                    console.error("Failed to send alert webhook", e);
                }

                // Add a delay of 500ms between alerts to avoid 429
                await new Promise(r => setTimeout(r, 500));
              }

              if (Object.keys(updatedTimes).length) {
                setAlertCooldowns((prev) => ({ ...prev, ...updatedTimes }))
              }
            }
          }
        }


      // End of fetchStats Logic
      }
    },
    [branchFilter]
  )

  // Track if we have done the initial load background refresh
  const hasInitialRefreshRun = useRef(false)

  // Trigger one-time background refresh when config is loaded
  useEffect(() => {
    if (!isConfigLoaded) return
    if (dashboards.length === 0) return
    if (hasInitialRefreshRun.current) return

    hasInitialRefreshRun.current = true

    const runInitialBackgroundRefresh = async () => {
      // Separate ADO and GitHub cards
      const adoCards = dashboards.filter(d => {
        const source = d.source || (d.orgUrl?.includes('github.com') ? 'github' : 'ado')
        return source === 'ado'
      })
      const ghaCards = dashboards.filter(d => {
        const source = d.source || (d.orgUrl?.includes('github.com') ? 'github' : 'ado')
        return source === 'github'
      })

      // All cards load in parallel for maximum speed
      // Use forceRefresh=false, fetchInBackground=false for initial load (should show loading)
      await Promise.all([
        ...adoCards.map((d) => fetchStats(d, false, false)),
        ...ghaCards.map((d) => fetchStats(d, false, false))
      ])
    }

    void runInitialBackgroundRefresh()
  }, [isConfigLoaded, dashboards, fetchStats])

  // Track refresh cycle count (0-4)
  // const refreshCycleRef = useRef(0)
  const isRefreshingRef = useRef(false)
  // const nextRefreshTimeRef = useRef<number>(Date.now() + 60000)

  // Use refs to access latest state in interval without resetting it
  const dashboardsRef = useRef(dashboards)
  const fetchStatsRef = useRef(fetchStats)

  // Sync Refs
  useEffect(() => {
    dashboardsRef.current = dashboards
  }, [dashboards])

  useEffect(() => {
    fetchStatsRef.current = fetchStats
  }, [fetchStats])

  // DISABLED: This effect was causing duplicate refreshes
  // The initial refresh is handled by runInitialBackgroundRefresh (line 2099)
  // User-triggered refreshes are handled by the refresh button (onRefresh callback)
  // Manual window changes are handled by runPeriodicRefresh.current (line 2246)
  /*
  useEffect(() => {
    let isCancelled = false

    const runBatched = async () => {
      // Allow user-initiated refresh (via dependency change) to override/overlap periodic refresh
      // The fetchStats function manages per-dashboard race conditions via latestFetchIdRef
      isRefreshingRef.current = true

      try {
        // Separate ADO and GitHub cards
        const adoCards = dashboards.filter(d => {
          const source = d.source || (d.orgUrl?.includes('github.com') ? 'github' : 'ado')
          return source === 'ado'
        })
        const ghaCards = dashboards.filter(d => {
          const source = d.source || (d.orgUrl?.includes('github.com') ? 'github' : 'ado')
          return source === 'github'
        })

        // Sort ADO cards by their layout position (top to bottom, left to right)
        const sortedAdoCards = [...adoCards].sort((a, b) => {
          const currentBp = currentBreakpointRef.current
          const savedLayout = layouts[currentBp] || []
          const aLayout = savedLayout.find((l: any) => l.i === a.id)
          const bLayout = savedLayout.find((l: any) => l.i === b.id)

          if (!aLayout || !bLayout) return 0

          // Sort by y (row) first, then by x (column)
          if (aLayout.y !== bLayout.y) return aLayout.y - bLayout.y
          return aLayout.x - bLayout.x
        })

        // ADO cards: batch of 6, sequential
        // GHA cards: all together, parallel with ADO
        const adoRefresh = async () => {
          const CHUNK_SIZE = 6
          for (let i = 0; i < sortedAdoCards.length; i += CHUNK_SIZE) {
            if (isCancelled) break
            const chunk = sortedAdoCards.slice(i, i + CHUNK_SIZE)
            await Promise.all(chunk.map(d => fetchStats(d)))
            if (isCancelled) break
          }
        }

        const ghaRefresh = async () => {
          if (!isCancelled) {
            await Promise.all(ghaCards.map(d => fetchStats(d)))
          }
        }

        // Run ADO and GHA refreshes in parallel
        await Promise.all([adoRefresh(), ghaRefresh()])
      } finally {
        if (!isCancelled) {
            isRefreshingRef.current = false
        }
      }
    }

    void runBatched()

    return () => {
        isCancelled = true
    }
  }, [dashboards, fetchStats])
  */

  // Handle branch filter changes
  // Only refresh dashboards that don't have cached data yet
  const prevBranchFilterRef = useRef<BranchFilter>(branchFilter)
  useEffect(() => {
    // Skip on initial mount (prevBranchFilterRef starts with the same value)
    if (prevBranchFilterRef.current === branchFilter) {
      prevBranchFilterRef.current = branchFilter
      return
    }

    prevBranchFilterRef.current = branchFilter

    // When branch filter changes, refresh all dashboards
    // For dashboards with cache: use in-memory filtering (instant update)
    // For dashboards without cache: trigger network fetch (will show loading)
    // This approach allows branch switching at any time without blocking
    const refreshAllDashboards = async () => {
      if (!dashboards.length) return

      // Split dashboards into those with and without cache
      const dashboardsWithCache: PipelineDashboard[] = []
      const dashboardsNeedingFetch: PipelineDashboard[] = []

      dashboards.forEach(d => {
        const hasCache = allStatsByIdRef.current[d.id] &&
                        allStatsByIdRef.current[d.id].rawRuns &&
                        allStatsByIdRef.current[d.id].rawRuns!.length > 0
        if (hasCache) {
          dashboardsWithCache.push(d)
        } else {
          dashboardsNeedingFetch.push(d)
        }
      })

      // Immediately update dashboards with cache (instant branch switch)
      dashboardsWithCache.forEach(d => {
        void fetchStats(d, false, false)
      })

      // For dashboards without cache, trigger network fetch in background
      // Don't block on these - let them complete independently
      // All cards load in parallel for maximum speed
      if (dashboardsNeedingFetch.length > 0) {
        void Promise.all(dashboardsNeedingFetch.map((d) => fetchStats(d, false, false)))
      }
    }

    void refreshAllDashboards()
  }, [branchFilter, dashboards, fetchStats])

  // Export runBatched so it can be called manually
  const runPeriodicRefresh = useRef<() => void>(() => {})

  // REMOVED: Periodic Refresh Effect
  // Per user request, we disabled auto-refresh while the page is open.
  // Data is only refreshed:
  // 1. On Mount (via fetchStats useEffect logic)
  // 2. On User Action (explicit refresh button if added, or modifying filters/window manually triggered refresh)
  // 3. On Manual Window Change (handleSaveWindowAndRefresh triggers runPeriodicRefresh.current)

  // However, handleSaveWindowAndRefresh relies on runPeriodicRefresh.current.
  // So we must define it, but WITHOUT the loop/timer.

  useEffect(() => {
    // Define the refresh function
    const executeRefresh = async () => {
      const currentDashboards = dashboardsRef.current
      if (!currentDashboards.length) return

      if (isRefreshingRef.current) return
      isRefreshingRef.current = true

      console.log('[ManualRefresh] Triggering full refresh');

      try {
        // All cards refresh in parallel for maximum speed
        // Pass forceRefresh=true to ensure network call happens
        await Promise.all(currentDashboards.map(d => fetchStatsRef.current(d, true)))
      } finally {
        isRefreshingRef.current = false
      }
    }

    // Expose via ref so handleSaveWindowAndRefresh can use it
    runPeriodicRefresh.current = executeRefresh

    // No timer is started here.
    return () => {
        runPeriodicRefresh.current = () => {}
    }
  }, []) // Empty dependency array ensures this effect runs ONCE

  // Auto-scroll when dragging cards near screen edges
  useEffect(() => {
    let scrollIntervalId: number | null = null
    let currentMouseY = 0
    let scrollContainer: HTMLElement | null = null

    // Find the scrollable container
    const findScrollContainer = () => {
      // Try to find dashboard-grid or its parent that can scroll
      const dashboardGrid = document.querySelector('.dashboard-grid')
      if (!dashboardGrid) return null

      // Check parents for scrollability
      let parent = dashboardGrid.parentElement
      while (parent) {
        const computedStyle = window.getComputedStyle(parent)
        const overflowY = computedStyle.overflowY
        const hasScroll = parent.scrollHeight > parent.clientHeight

        if (hasScroll || overflowY === 'auto' || overflowY === 'scroll') {
          return parent
        }
        parent = parent.parentElement
        if (parent === document.body) break
      }

      return null
    }

    const handleMouseMove = (e: MouseEvent) => {
      currentMouseY = e.clientY
    }

    const handleDragStart = () => {
      // Find scroll container on first drag
      if (!scrollContainer) {
        scrollContainer = findScrollContainer()
      }

      // Start checking for edge proximity when drag begins
      scrollIntervalId = setInterval(() => {
        const scrollThreshold = 100 // Pixels from edge to trigger scroll
        const scrollSpeed = 15 // Pixels to scroll per tick
        const viewportHeight = window.innerHeight

        // Check if near top edge
        if (currentMouseY < scrollThreshold) {
          const intensity = 1 - (currentMouseY / scrollThreshold) // 0 to 1, stronger near edge
          if (scrollContainer) {
            scrollContainer.scrollBy(0, -scrollSpeed * intensity)
          } else {
            window.scrollBy(0, -scrollSpeed * intensity)
          }
        }
        // Check if near bottom edge
        else if (currentMouseY > viewportHeight - scrollThreshold) {
          const intensity = (currentMouseY - (viewportHeight - scrollThreshold)) / scrollThreshold
          if (scrollContainer) {
            scrollContainer.scrollBy(0, scrollSpeed * intensity)
          } else {
            window.scrollBy(0, scrollSpeed * intensity)
          }
        }
      }, 16) // ~60fps
    }

    const handleDragStop = () => {
      if (scrollIntervalId) {
        clearInterval(scrollIntervalId)
        scrollIntervalId = null
      }
    }

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement
      // Check if dragging a card (via the drag handle)
      if (target.closest('.dashboard-card-header')) {
        handleDragStart()
      }
    }

    // Listen for mouse movements globally
    document.addEventListener('mousemove', handleMouseMove)
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('mouseup', handleDragStop)

    return () => {
      document.removeEventListener('mousemove', handleMouseMove)
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('mouseup', handleDragStop)
      if (scrollIntervalId) {
        clearInterval(scrollIntervalId)
      }
    }
  }, [])


  function handleLayoutChange(currentLayout: any, allLayouts: any) {
    // Don't save layout changes when filters are active - this prevents layout corruption
    // when cards are filtered out and then restored
    const hasActiveFilter = cardFilterSource !== 'all' || cardFilterType !== 'all' || cardFilterTitle.trim()

    // Check if the number of visible cards changed - indicates filter state is changing
    const currentCount = filteredDashboards.length
    const previousCount = previousFilteredCountRef.current
    const isFilterTransitioning = currentCount !== previousCount

    // Check if we're still within the debounce period after a filter transition
    const now = Date.now()
    const timeSinceTransition = now - filterTransitionTimeRef.current
    const isInDebounce = timeSinceTransition < 300 // 300ms debounce

    if (hasActiveFilter) {
      return
    }

    if (isFilterTransitioning) {
      previousFilteredCountRef.current = currentCount
      filterTransitionTimeRef.current = now
      return
    }

    if (isInDebounce) {
      return
    }

    previousFilteredCountRef.current = currentCount

    // Enforce strict sequential layout (Left->Right, Top->Bottom)
    // No gaps allowed. Snaps to grid.

    const bp = currentBreakpointRef.current
    const currentCols = LAYOUT_COLS[bp as keyof typeof LAYOUT_COLS] || 3

    // Safety fallback for unknown breakpoint
    const itemsPerRow = Math.max(1, currentCols)

    // 1. Sort by visual position: Y asc, then X asc
    const sorted = [...currentLayout].sort((a, b) => {
      // Small tolerance for Y in case of slight misalignment, though RGL usually snaps
      if (a.y === b.y) return a.x - b.x
      return a.y - b.y
    })

    // 2. Re-assign coordinates based on index
    const compacted = sorted.map((l, index) => {
        const colIndex = index % itemsPerRow
        const rowIndex = Math.floor(index / itemsPerRow)
        return {
            ...l,
            x: colIndex, // w=1
            y: rowIndex * 12,
            w: 1,
            h: 12
        }
    })

    // 3. Update allLayouts with the strictly compacted layout for the current breakpoint
    const nextLayouts = {
        ...allLayouts,
        [bp]: compacted
    }

    setLayouts(nextLayouts)
  }

  function handleRemoveDashboard(id: string) {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    openDialog(
      'Remove Dashboard',
      'Are you sure you want to remove this dashboard card?',
      () => {
        setDashboards((prev) => prev.filter((d) => d.id !== id))

        setStatsById((prev) => {
          const { [id]: _removed, ...rest } = prev
          return rest
        })

        setLoadingById((prev) => {
          const { [id]: _removed, ...rest } = prev
          return rest
        })

        setErrorById((prev) => {
          const { [id]: _removed, ...rest } = prev
          return rest
        })

        setLayouts((prev) => removeDashboardFromLayouts(prev, id))
      },
      true,
      'Remove',
    )
  }

  function handleRenameDashboard(id: string, newName: string) {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    if (!id || !newName.trim()) return
    setDashboards((prev) => prev.map((d) => (d.id === id ? { ...d, name: newName.trim() } : d)))
  }



  function handleBranchFilterChange(filter: BranchFilter) {
    setBranchFilter(filter)
  }

  // Filter dashboards based on card filters
  const filteredDashboards = useMemo(() => {
    const result = dashboards.filter((d) => {
      // Filter by source (ADO/GitHub)
      if (cardFilterSource !== 'all') {
        const dashboardSource = d.source || 'ado'
        if (cardFilterSource === 'github' && dashboardSource !== 'github') return false
        if (cardFilterSource === 'ado' && dashboardSource !== 'ado') return false
      }

      // Filter by card type (standard/efficiency)
      if (cardFilterType !== 'all') {
        const dashboardType = d.cardType === 'efficiency' || d.cardType === 'stage-breakdown' ? 'efficiency' : 'standard'
        if (cardFilterType !== dashboardType) return false
      }

      // Filter by title (case insensitive)
      if (cardFilterTitle.trim()) {
        const searchTerm = cardFilterTitle.toLowerCase().trim()
        if (!d.name.toLowerCase().includes(searchTerm)) return false
      }

      return true
    })

    return result
  }, [dashboards, cardFilterSource, cardFilterType, cardFilterTitle])

  function openNewDashboardModal() {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    setNewDashboard({ open: true, name: '', definitionId: '', cardType: 'standard', source: 'ado' })
  }

  function closeNewDashboardModal() {
    setNewDashboardClosing(true)
    setTimeout(() => {
      setNewDashboard((prev) => ({ ...prev, open: false }))
      setNewDashboardClosing(false)
    }, 200)
  }

  function closeAdminModal() {
    setAdminModalClosing(true)
    setTimeout(() => {
      setShowAdminModal(false)
      setAdminModalClosing(false)
    }, 200)
  }

  function closeHistoryPayload() {
    setHistoryPayloadClosing(true)
    setTimeout(() => {
      setSelectedHistoryPayload(null)
      setHistoryPayloadClosing(false)
    }, 200)
  }

  function openAlertManagerForDashboard(d: PipelineDashboard) {
    setAlertManager({
      open: true,
      targetId: d.id,
    })
    setIsCreatingAlert(false)
    setAlertEditor({
      type: 'queue-duration',
      threshold: '',
      webhookUrl: '',
      branch: 'all',
      cooldownHours: '',
    })
  }

  function closeAlertManager() {
    setAlertManager((prev) => ({
      ...prev,
      open: false,
    }))
    setIsCreatingAlert(false)
    setAlertEditor({
      type: 'queue-duration',
      threshold: '',
      webhookUrl: '',
      branch: 'all',
      cooldownHours: '',
    })
    if (alertOverviewWasOpenRef.current) {
      alertOverviewWasOpenRef.current = false
      setAlertOverviewOpen(true)
    }
  }

  function handleCreateDashboard(e: FormEvent) {
    e.preventDefault()
    const name = newDashboard.name.trim()
    const inputId = newDashboard.definitionId.trim()
    if (!name || !inputId) return

    let defId = inputId
    let source: 'ado' | 'github' = newDashboard.source
    let orgUrl: string | undefined
    let project: string | undefined

    if (source === 'github') {
        // GitHub URL Parsing
        // Expect: https://github.com/contoso-mobile/app-ios/actions/workflows/ios-build-validation.yml
        const ghMatch = inputId.match(/github\.com\/([^/]+)\/([^/]+)\/actions\/workflows\/([^/]+)/)
        if (ghMatch) {
            // orgUrl = https://github.com/owner
            orgUrl = `https://github.com/${ghMatch[1]}`
            project = ghMatch[2]
            // definitionId = filename (e.g. ios-build-validation.yml)
            defId = ghMatch[3]
        }
    }

    const id = `${defId}-${Date.now()}`
    const next: PipelineDashboard = {
      id,
      name,
      definitionId: defId,
      source,
      orgUrl,
      project,
      cardType: newDashboard.cardType
    }
    setDashboards((prev) => [...prev, next])
    setLayouts((prev) => addDashboardToLayouts(prev, next))
    setNewDashboard({ open: false, name: '', definitionId: '', cardType: 'standard', source: 'ado' })
    void fetchStats(next)
  }

  // --- Inline owner/backup edit helpers ---
  function startEditingOwnerField(dashboardId: string, alertIndex: number, field: 'primaryOwner' | 'backupOwner', currentValue: string) {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    setEditingOwnerField(`${dashboardId}::${alertIndex}::${field}`)
    setEditingOwnerValue(currentValue || '')
  }

  function commitOwnerFieldEdit() {
    if (!editingOwnerField) return
    const [dashboardId, indexStr, field] = editingOwnerField.split('::')
    const alertIndex = Number(indexStr)
    const trimmed = editingOwnerValue.trim()

    setDashboards((prev) =>
      prev.map((d) => {
        if (d.id !== dashboardId || !Array.isArray(d.alerts)) return d
        const newAlerts = d.alerts.map((a, i) => {
          if (i !== alertIndex) return a
          return { ...a, [field]: trimmed || undefined }
        })
        return { ...d, alerts: newAlerts }
      })
    )
    setEditingOwnerField(null)
    setEditingOwnerValue('')
  }

  function cancelOwnerFieldEdit() {
    setEditingOwnerField(null)
    setEditingOwnerValue('')
  }

  function handleSaveAlert(e: FormEvent) {
    e.preventDefault()
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    if (!alertManager.targetId) return

    const thresholdNumber = Number(alertEditor.threshold)
    // For 'new-failure', threshold is not used, so we skip validation for it.
    // For 'consecutive-failure-icm', webhookUrl is optional (handled by backend env var + fixed URL).
    if (!alertEditor.webhookUrl && alertEditor.type !== 'consecutive-failure-icm') {
      return
    }
    if (alertEditor.type !== 'new-failure' && (Number.isNaN(thresholdNumber) || thresholdNumber <= 0)) {
      return
    }

    const cooldownNumber = Number(alertEditor.cooldownHours)
    const cooldownHours = !Number.isNaN(cooldownNumber) && cooldownNumber > 0 ? cooldownNumber : undefined

    const updated: PipelineAlertConfig = {
      type: alertEditor.type ?? 'queue-count',
      threshold: alertEditor.type === 'new-failure' ? 1 : thresholdNumber,
      webhookUrl: alertEditor.type === 'consecutive-failure-icm' ? (alertEditor.webhookUrl || 'ICM') : alertEditor.webhookUrl,
      branch: alertEditor.branch ?? 'all',
      cooldownHours,
      primaryOwner: (alertEditor as any).primaryOwner,
      backupOwner: (alertEditor as any).backupOwner,
      icmRoutingId: (alertEditor as any).icmRoutingId,
      icmSeverity: (alertEditor as any).icmSeverity,
      icmKey: (alertEditor as any).icmKey,
    }

    setDashboards((prev) =>
      prev.map((d) => {
        if (d.id !== alertManager.targetId) return d

        const legacyAlert = (d as any).alert as PipelineAlertConfig | undefined
        const baseAlerts = Array.isArray(d.alerts)
          ? d.alerts
          : legacyAlert
            ? [legacyAlert]
            : []

        const next: any = {
          ...d,
          alerts: [...baseAlerts, updated],
        }

        if (legacyAlert) {
          delete next.alert
        }

        return next as PipelineDashboard
      }),
    )

    // Add a small delay to allow the new alert row to render with the "hidden" style (because isCreatingAlert is still true)
    // before switching isCreatingAlert to false. This ensures the CSS transition for the buttons plays smoothly for the new row too.
    requestAnimationFrame(() => {
      setIsCreatingAlert(false)
      setAlertEditor({
        type: 'queue-duration',
        threshold: '',
        webhookUrl: '',
        branch: 'all',
        cooldownHours: '',
      })
    })
  }

  function handleDeleteAlert(dashboardId: string, index: number) {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    openDialog(
      'Delete Alert',
      'Are you sure you want to delete this alert?',
      () => {
        setDashboards((prev) =>
          prev.map((d) => {
            if (d.id !== dashboardId) return d

            const hasArrayAlerts = Array.isArray(d.alerts) && d.alerts.length > 0
            const legacyAlert = (d as any).alert as PipelineAlertConfig | undefined

            const clone: any = { ...d }

            if (hasArrayAlerts) {
              clone.alerts = d.alerts!.filter((_, i) => i !== index)
            } else if (legacyAlert) {
              delete clone.alert
            }

            return clone as PipelineDashboard
          }),
        )
      },
      true,
      'Delete',
    )
  }

  function handleStartCreateAlert() {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    if (!alertManager.targetId) return
    setIsCreatingAlert(true)
    setAlertEditor({
      type: 'queue-duration',
      threshold: '',
      webhookUrl: '',
      branch: branchFilter,
      cooldownHours: '',
    })
  }

  function handleToggleAlert(dashboardId: string, index: number) {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    setDashboards((prev) =>
      prev.map((d) => {
        if (d.id !== dashboardId) return d
        const hasArrayAlerts = Array.isArray(d.alerts) && d.alerts.length > 0
        if (!hasArrayAlerts) return d
        const clone: any = { ...d }
        clone.alerts = d.alerts!.map((a, i) => {
          if (i !== index) return a
          return { ...a, enabled: a.enabled === false ? true : false }
        })
        return clone as PipelineDashboard
      }),
    )
  }

  async function handleToggleAlertMute() {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    setAlertsMuteSaving(true)
    try {
      const resp = await fetch('/api/alert-mute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ muted: !alertsMuted }),
      })
      const data = await resp.json()
      if (data.success) {
        setAlertsMuted(data.muted)
      }
    } catch (e) {
      console.error('Failed to toggle alert mute:', e)
    } finally {
      setAlertsMuteSaving(false)
    }
  }

  function handleCancelCreateAlert() {
    setIsCreatingAlert(false)
    setAlertEditor({
      type: 'queue-duration',
      threshold: '',
      webhookUrl: '',
      branch: branchFilter,
      cooldownHours: '',
    })
  }

  function handleTestAlert(alert: PipelineAlertConfig, dashboardId: string) {
    if (!isAdmin) { openPermissionDeniedDialog(); return }
    if (!alert.webhookUrl && alert.type !== 'consecutive-failure-icm') return

    openDialog(
      'Test Alert',
      <>
        Are you sure you want to test this alert?
        <br />
        <br />
        {alert.type === 'consecutive-failure-icm' ? (
             <span style={{ fontSize: '0.85em', fontFamily: 'monospace', wordBreak: 'break-all', color: '#9ca3af' }}>
                Mode: IcM Incident Creation
             </span>
        ) : (
            <span style={{ fontSize: '0.85em', fontFamily: 'monospace', wordBreak: 'break-all', color: '#9ca3af' }}>
              Webhook URL: {alert.webhookUrl}
            </span>
        )}
      </>,
      () => {
        const dashboard = dashboards.find((d) => d.id === dashboardId)
        const stats = statsById[dashboardId]

        let link = stats?.pipelineUrl || ''

        // Try to find a relevant run for the link
        if (alert.type === 'queue-duration') link = stats?.longestQueuedRunUrl || stats?.latestRunUrl || link
        else if (alert.type === 'run-duration') link = stats?.longestRunningRunUrl || stats?.latestRunUrl || link
        else if (alert.type === 'new-failure' || alert.type === 'consecutive-failure' || alert.type === 'consecutive-failure-icm') {
            // Prefer a failed run if available
            const failedRun = stats?.rawRuns?.find(r => (r.result || '').toLowerCase() === 'failed')
            link = failedRun?.url || stats?.latestRunUrl || link
        }

        const pipeline = dashboard?.name ?? '(test pipeline)'

        let reason = `Queue count > ${alert.threshold}`
        if (alert.type === 'queue-duration') reason = `Queue duration > ${alert.threshold} minutes`
        else if (alert.type === 'run-duration') reason = `Run duration > ${alert.threshold} minutes`
        else if (alert.type === 'new-failure') reason = 'New failure detected'
        else if (alert.type === 'consecutive-failure') reason = `${alert.threshold} consecutive failures`
        else if (alert.type === 'consecutive-failure-icm') reason = `${alert.threshold} consecutive failures (IcM)`

        const isFailure = alert.type === 'new-failure' || alert.type === 'consecutive-failure' || alert.type === 'consecutive-failure-icm'

        const payload: any = {}

        if (!isFailure) {
           payload.link = link
           payload.pipeline = pipeline
           payload.reason = reason
        }

        if (isFailure && dashboard) {
             const isiOS = (dashboard.orgUrl || '').toLowerCase().includes('ios') || dashboard.name.toLowerCase().includes('ios') || dashboard.definitionId.toLowerCase().includes('ios')
             // For test, we mock some values or use what we have
             payload.backup_owner = alert.backupOwner || ''
             payload.html_url = link
             payload.workflow_name = dashboard.name
             payload.primary_owner = alert.primaryOwner || ''
             const consFailures = (alert.type === 'consecutive-failure' || alert.type === 'consecutive-failure-icm') ? String(alert.threshold) : "1"
             payload.consecutive_failures = consFailures
             payload.head_branch = "main" // Test mock
             payload.repository = dashboard.project || dashboard.name
             payload.conclusion = 'failure'
             payload.emoji = isiOS ? ":ios:" : ":android:"

             if (alert.type === 'consecutive-failure-icm') {
                 // Additional explicit fields for backend helper
                 payload.run_url = link;
             }
        }

        void (async () => {
          const entry = await sendAlertWebhook(alert.webhookUrl, payload, alert.type, {
              icmKey: alert.icmKey,
              icmRoutingId: alert.icmRoutingId,
              icmSeverity: alert.icmSeverity
          }, dashboardId, {
              type: alert.type,
              threshold: alert.threshold,
              branch: alert.branch,
              cooldownHours: alert.cooldownHours,
              webhookUrl: alert.webhookUrl,
              icmRoutingId: alert.icmRoutingId,
              icmSeverity: alert.icmSeverity,
          })

          // Add extra fields to history entry for UI display
          entry.isTest = true
          entry.payload = payload // Save payload for test alerts too

          if (isFailure) {
             entry.runLink = link
             entry.runNumber = stats?.latestRunId || 0
          }

          setDashboards((prev) =>
            prev.map((d) => {
              if (d.id !== dashboardId) return d
              const newAlerts = (d.alerts || []).map((a) => {
                if (isSameAlert(a, alert)) {
                  return { ...a, history: [...(a.history || []), entry].slice(-50) }
                }
                return a
              })
              return { ...d, alerts: newAlerts }
            }),
          )
          // eslint-disable-next-line no-alert
          window.alert(
            `Test Alert Result:\nSuccess: ${entry.success}\nStatus: ${entry.status}${entry.error ? '\nError: ' + entry.error : ''}`,
          )
        })()
      },
      false,
      'Test Alert',
    )
  }

  const RateLimitBadge = ({ data, hasError }: { data: GitHubRateLimitResponse | null; hasError: boolean }) => {
    const handleClick = () => {
      // Open auth alert config modal instead of GitHub docs
      setAuthAlertTestResult(null)
      setShowAuthAlertModal(true)
      // Fetch health status
      setAuthHealthLoading(true)
      fetch('/api/github/auth-health')
        .then(r => r.json())
        .then(h => setAuthHealthStatus(h))
        .catch(() => setAuthHealthStatus(null))
        .finally(() => setAuthHealthLoading(false))
    };

    if (hasError || !data || !data.available) {
      return (
        <div
          className="rate-limit-badge-fixed rate-limit-circle rate-limit-unavailable"
          title="GitHub API 额度数据暂不可用 - 点击配置认证告警"
          onClick={handleClick}
        >
          <div className="rate-limit-bg-logo">
            <svg viewBox="0 0 16 16" width="100%" height="100%" fill="currentColor" opacity="0.15">
              <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
            </svg>
          </div>
          <div className="rate-limit-content">
            <div className="rate-limit-text">API</div>
            <div className="rate-limit-text rate-limit-quota">Quota</div>
            <div className="rate-limit-text rate-limit-percent">---%</div>
          </div>
        </div>
      )
    }

    const remaining = data.remaining || 0
    const limit = data.limit || 5000
    const percentRemaining = limit > 0 ? (remaining / limit) * 100 : 0

    let statusClass = 'rate-limit-ok'
    if (percentRemaining < 30) {
      statusClass = 'rate-limit-critical'
    } else if (percentRemaining < 70) {
      statusClass = 'rate-limit-warning'
    }

    const formatResetTime = (resetIn: number) => {
      const hours = Math.floor(resetIn / 3600)
      const minutes = Math.floor((resetIn % 3600) / 60)
      const seconds = resetIn % 60

      if (hours > 0) return `${hours}小时 ${minutes}分钟`
      if (minutes > 0) return `${minutes}分钟 ${seconds}秒`
      return `${seconds}秒`
    }

    const tooltipContent = `GitHub API 速率限制
剩余额度: ${remaining} / ${limit} (${percentRemaining.toFixed(1)}%)
已使用: ${data.used || 0}
将在以下时间重置: ${data.resetIn ? formatResetTime(data.resetIn) : '未知'}
最后检查时间: ${data.lastUpdated ? new Date(data.lastUpdated).toLocaleTimeString() : '未知'}

点击配置 GitHub App 认证告警`

    return (
      <div
        className={`rate-limit-badge-fixed rate-limit-circle ${statusClass}`}
        title={tooltipContent}
        onClick={handleClick}
      >
        <div className="rate-limit-bg-logo">
          <svg viewBox="0 0 16 16" width="100%" height="100%" fill="currentColor" opacity="0.15">
            <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
          </svg>
        </div>
        <div className="rate-limit-content">
          <div className="rate-limit-text">API</div>
          <div className="rate-limit-text rate-limit-quota">Quota</div>
          <div className="rate-limit-text rate-limit-percent">{percentRemaining.toFixed(1)}%</div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      {showDemoNotice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="demo-notice-title"
          onClick={() => setShowDemoNotice(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 10000,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 440, width: '100%',
              background: 'var(--surface, #1e1e1e)', color: 'var(--text, #f5f5f5)',
              borderRadius: 12, padding: '1.75rem',
              boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
              border: '1px solid rgba(255,255,255,0.1)',
              fontFamily: 'inherit',
            }}
          >
            <h2 id="demo-notice-title" style={{ margin: '0 0 0.75rem', fontSize: '1.25rem', fontWeight: 600 }}>
              Demo Mode
            </h2>
            <p style={{ margin: '0 0 1.25rem', lineHeight: 1.6, fontSize: '0.95rem', opacity: 0.9 }}>
              This is a public demo. <strong>All data shown here is mock data</strong> — pipelines,
              metrics, queues, owners and alerts are synthetic and do not reflect any real systems.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowDemoNotice(false)}
                autoFocus
                style={{
                  background: '#3b82f6', color: '#fff', border: 'none',
                  borderRadius: 8, padding: '0.55rem 1.25rem',
                  fontSize: '0.95rem', fontWeight: 600, cursor: 'pointer',
                }}
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
      <header className="app-header" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
        {/* Row 1: Title on left, Merge Queues + Actions on right */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', gap: '1rem' }}>
          <div className="app-title" style={{ minWidth: '200px', flexShrink: 1, overflow: 'hidden' }}>
            <div className="app-title-main" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <svg className="app-title-logo" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }} aria-label="Mobile Pipelines" role="img">
                <rect x="0.5" y="0.5" width="23" height="23" rx="6" fill="#3b82f6" />
                <circle cx="7" cy="7" r="2" fill="#fff" />
                <circle cx="7" cy="17" r="2" fill="#fff" />
                <circle cx="17" cy="12" r="2" fill="#fff" />
                <path d="M7 9v6M9 7h4a2 2 0 0 1 2 2v1M9 17h4a2 2 0 0 0 2-2v-1" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>Mobile Pipelines</span>
            </div>
          </div>

          {/* Right side: Merge Queues + Create Card + Profile - flexShrink: 0 prevents compression */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexShrink: 0 }}>
          {!alertManager.open && (
            <div className="merge-queue-header-group" style={{ flexShrink: 0 }}>
              <div className="merge-queue-group-label" title="Merge Queues">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.5 }}>
                  <circle cx="6" cy="6" r="3" />
                  <circle cx="6" cy="18" r="3" />
                  <line x1="6" y1="9" x2="6" y2="15" />
                  <circle cx="18" cy="18" r="3" />
                  <path d="M18 15v-2a4 4 0 0 0-4-4h-4" />
                  <polyline points="13 12 10 9 13 6" />
                </svg>
              </div>
              {mergeQueues.map((q) => (
                <a key={q.name} href={q.url} className="merge-queue-compact" target="_blank" rel="noreferrer">
                  <div className="merge-queue-icon-title">
                    {getIconForName(q.name)}
                  </div>
                  <div className="merge-queue-compact-stats">
                  <span className="compact-stat" title="Queued">Queued: {q.count > 5 ? 5 : q.count}</span>
                  {q.count > 5 && (
                    <>
                      <span className="compact-sep">|</span>
                      <span className="compact-stat" title="Pending">Pending: {q.count - 5}</span>
                    </>
                  )}
                  {q.count > 0 && (
                    <>
                      <span className="compact-sep">|</span>
                      <span className="compact-stat" title="Oldest Wait Time">
                       Duration: <DurationTimer dateString={q.oldestQueuedDate} />
                      </span>
                    </>
                  )}
                  </div>
                  <div className={`merge-queue-dot ${q.error ? (q.error === 'Loading...' ? 'dot-loading' : 'dot-error') : q.count > 0 ? 'dot-queued' : 'dot-ok'}`} />
                </a>
              ))}
            </div>
          )}
          {alertManager.open && (
            <button className="add-dashboard-btn" onClick={closeAlertManager} type="button" style={{ flexShrink: 0 }}>
              <span>Back</span>
            </button>
          )}
          <button
            className="add-dashboard-btn"
            onClick={() => setShowAdminModal(true)}
            type="button"
            title="Profile & Admins"
            style={{
              background: '#334155',
              border: '1px solid #475569',
              width: '40px',
              height: '40px',
              padding: 0,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
              cursor: 'pointer',
              flexShrink: 0
            }}
          >
             {userEmail ? (
                generateCartoonAvatar(userEmail)
             ) : (
               <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#e2e8f0' }}>
                 <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                 <circle cx="12" cy="7" r="4" />
               </svg>
             )}
          </button>
          </div>
        </div>

        {/* Row 2: Filter controls */}
        {!alertManager.open && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          flexWrap: 'wrap',
          marginTop: '0.5rem'
        }}>
          {/* Unified control bar */}
          <div ref={filterPanelRef} style={{
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            flexWrap: 'wrap',
            padding: '0.5625rem 1rem',
            border: '1px solid rgba(71, 85, 105, 0.3)',
            borderRadius: '12px',
            background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.4), rgba(15, 23, 42, 0.3))',
            boxShadow: '0 2px 8px rgba(0, 0, 0, 0.15)',
            backdropFilter: 'blur(8px)'
          }}>
            <svg viewBox="0 0 24 24" width="21.6" height="21.6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: '#94a3b8', flexShrink: 0 }}>
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
            </svg>
            <div style={{ width: '1px', height: '24px', background: 'rgba(71, 85, 105, 0.4)', flexShrink: 0 }} />
            <div className="window-config">
              <span className="window-config-label">Days</span>
              <select
                className="window-config-select"
                value={windowValueInput}
                onChange={(e) => {
                  const val = e.target.value
                  setWindowValueInput(val)
                  const num = parseInt(val, 10)
                  if (!isNaN(num) && num >= 1 && num <= 7) {
                    setWindowConfig(prev => ({ ...prev, value: num }))
                    setTimeout(() => {
                      dashboards.forEach(d => fetchStatsRef.current(d, false))
                    }, 0)
                  }
                }}
              >
                {[1, 2, 3, 4, 5, 6, 7].map(n => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>
            <div className="window-config">
              <span className="window-config-label">Branch</span>
              <select
                className="window-config-select"
                value={branchFilter}
                onChange={(e) => handleBranchFilterChange(e.target.value as BranchFilter)}
              >
                <option value="all">All</option>
                <option value="main">Main</option>
                <option value="merge-queue">Merge queue</option>
                <option value="pr">PR</option>
              </select>
            </div>
            <div style={{ width: '1px', height: '24px', background: 'rgba(71, 85, 105, 0.4)', flexShrink: 0 }} />
            <button
              type="button"
              className={`control-bar-filter-btn${showFilters ? ' active' : ''}`}
              onClick={() => setFiltersExpanded(prev => !prev)}
              title="Toggle filters"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              {hasActiveFilter && (
                <span className="control-bar-filter-dot" />
              )}
            </button>
            {showFilters && (
              <>
                <div className="window-config">
                  <select
                    className="window-config-select"
                    value={cardFilterSource}
                    onChange={(e) => startTransition(() => setCardFilterSource(e.target.value as 'all' | 'ado' | 'github'))}
                  >
                    <option value="all">All Sources</option>
                    <option value="ado">Azure</option>
                    <option value="github">Github</option>
                  </select>
                </div>
                <div className="window-config">
                  <select
                    className="window-config-select"
                    value={cardFilterType}
                    onChange={(e) => startTransition(() => setCardFilterType(e.target.value as 'all' | 'standard' | 'efficiency'))}
                  >
                    <option value="all">All Types</option>
                    <option value="standard">Standard</option>
                    <option value="efficiency">Efficiency</option>
                  </select>
                </div>
                <div className="window-config">
                  <input
                    className="window-config-input"
                    type="text"
                    placeholder="Search..."
                    value={cardFilterTitle}
                    onChange={(e) => startTransition(() => setCardFilterTitle(e.target.value))}
                    style={{ width: cardFilterTitle ? `${Math.max(120, Math.min(300, cardFilterTitle.length * 10 + 60))}px` : '120px' }}
                  />
                </div>
                {hasActiveFilter && (
                  <>
                    <span style={{ fontSize: '0.85rem', color: '#94a3b8', marginLeft: '0.5rem' }}>
                      ({filteredDashboards.length}/{dashboards.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        startTransition(() => {
                          setCardFilterSource('all')
                          setCardFilterType('all')
                          setCardFilterTitle('')
                        })
                      }}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#94a3b8',
                        cursor: 'pointer',
                        padding: '0.25rem 0.5rem',
                        fontSize: '0.85rem',
                        textDecoration: 'underline'
                      }}
                      title="Clear all filters"
                    >
                      Clear
                    </button>
                  </>
                )}
              </>
            )}
          </div>

          {/* Spacer to push buttons to the right */}
          <div style={{ flexGrow: 1 }} />

          {/* Generate Report button */}
          {!alertManager.open && (
            <button
              className="add-dashboard-btn"
              onClick={handleGenerateReport}
              type="button"
              style={{ flexShrink: 0 }}
              disabled={reportLoading}
              title="Generate Report"
            >
              <span className="add-dashboard-icon">
                {reportLoading ? (
                  <svg className="header-btn-spinner" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><path d="M21 12a9 9 0 1 1-6.219-8.56"></path></svg>
                ) : (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line></svg>
                )}
              </span>
              <span className="header-btn-label">{reportLoading ? 'Generating…' : 'Generate Report'}</span>
            </button>
          )}

          {/* Alert Overview button */}
          {!alertManager.open && (
            <button
              className="add-dashboard-btn"
              onClick={() => setAlertOverviewOpen(true)}
              type="button"
              style={{ flexShrink: 0 }}
              title="Alert Overview"
            >
              <span className="add-dashboard-icon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
              </span>
              <span className="header-btn-label">Alert Overview</span>
            </button>
          )}

          {/* Package Size button */}
          {!alertManager.open && (
            <a
              className="add-dashboard-btn"
              href="/package-size?theme=dark"
              target="_blank"
              rel="noreferrer"
              style={{
                flexShrink: 0,
                textDecoration: 'none',
                borderRadius: '999px',
                border: '1px solid rgba(75, 85, 99, 0.85)',
                padding: '0.5rem 1.1rem',
                background: 'radial-gradient(circle at top left, #111827 0%, #020617 55%, #000000 100%)',
                color: '#e5f3ff',
                boxShadow: '0 0 0 1px rgba(15, 23, 42, 0.6), 0 18px 45px rgba(0, 0, 0, 0.9)',
                cursor: 'pointer',
              }}
              title="Package Size"
            >
              <span className="add-dashboard-icon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>
              </span>
              <span className="header-btn-label">Package Size</span>
            </a>
          )}

          {/* Create Card button */}
          {!alertManager.open && (
            <button
              className="add-dashboard-btn"
              onClick={openNewDashboardModal}
              type="button"
              style={{ flexShrink: 0 }}
              title="Create Card"
            >
              <span className="add-dashboard-icon">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
              </span>
              <span className="header-btn-label">Create Card</span>
            </button>
          )}
        </div>
        )}
      </header>

      <main className="app-main">
        {!isConfigLoaded && dashboards.length === 0 ? (
          <div className="app-loading-container">
            <div className="app-loading-spinner" />
            <div className="app-loading-text">Loading configuration...</div>
          </div>
        ) : dashboards.length === 0 ? (
          <div className="dashboard-grid-empty">
            <div className="dashboard-grid-empty-inner">
              <div className="dashboard-grid-empty-title">No pipelines configured</div>
              <div className="dashboard-grid-empty-sub">
                Click the plus button to add a dashboard. Provide a friendly name and the Azure DevOps definitionId
                from the _build URL (e.g. https://contoso.visualstudio.com/MobileApps/_build?definitionId=50210).
              </div>
              <button type="button" onClick={openNewDashboardModal}>
                <span className="add-dashboard-icon">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
                </span>{' '}
                New dashboard
              </button>
            </div>
          </div>
        ) : filteredDashboards.length === 0 ? (
          <div className="dashboard-grid-empty">
            <div className="dashboard-grid-empty-inner">
              <div className="dashboard-grid-empty-title">No matching pipelines</div>
              <div className="dashboard-grid-empty-sub">
                No pipelines match the current filters. Try adjusting your filter criteria.
              </div>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  startTransition(() => {
                    setCardFilterSource('all')
                    setCardFilterType('all')
                    setCardFilterTitle('')
                  })
                }}
                style={{ marginTop: '1rem' }}
              >
                Clear Filters
              </button>
            </div>
          </div>
        ) : (
          <>
            {!isLayoutReady && (
              <div className="app-loading-container">
                <div className="app-loading-spinner"></div>
                <div className="app-loading-text">Loading dashboard...</div>
              </div>
            )}
            <div className="dashboard-grid" style={{
              opacity: isPending ? 0.6 : (isLayoutReady ? 1 : 0),
              transition: isLayoutReady ? 'opacity 0.3s ease' : 'none',
              pointerEvents: isLayoutReady ? 'auto' : 'none'
            }}>
              <div className="layout-grid">
              {/* Floating button removed as requested */}
              {/* Helper to get layout for a card from saved layouts */}
              {(() => {
                const currentBp = currentBreakpointRef.current
                const savedLayout = layouts[currentBp] || []
                const hasActiveFilter = cardFilterSource !== 'all' || cardFilterType !== 'all' || cardFilterTitle.trim()

                const getCardLayout = (cardId: string, index: number) => {
                  // When filter is active, arrange cards sequentially from left to right, top to bottom
                  if (hasActiveFilter) {
                    const cols = LAYOUT_COLS[currentBp as keyof typeof LAYOUT_COLS] || 3
                    const x = index % cols
                    const y = Math.floor(index / cols) * 12
                    return { i: cardId, h: 12, w: 1, x, y }
                  }

                  // When no filter, use saved positions
                  const saved = savedLayout.find((l: any) => l.i === cardId)
                  if (saved) {
                    return { i: cardId, h: saved.h, w: saved.w, x: saved.x, y: saved.y }
                  }
                  // Fallback if no saved layout exists
                  return { i: cardId, h: 12, w: 1 }
                }

                // Build the layouts object to pass to ResponsiveGridLayout
                // When filter is active, create a compact layout for filtered cards
                // When no filter, use the saved layouts
                const gridLayouts = hasActiveFilter ? {
                  [currentBp]: filteredDashboards.map((d, index) => getCardLayout(d.id, index))
                } : layouts

                return (
              <ResponsiveGridLayout
                className="layout"
                layouts={gridLayouts}
                breakpoints={LAYOUT_BREAKPOINTS}
                cols={LAYOUT_COLS}
                rowHeight={26}
                margin={[10, 10]}
                draggableHandle=".dashboard-card-header"
                isBounded
                compactType="vertical"
                onLayoutChange={handleLayoutChange}
                isDraggable={isAdmin && cardFilterSource === 'all' && cardFilterType === 'all' && !cardFilterTitle.trim()}
                onBreakpointChange={(bp) => {
                  currentBreakpointRef.current = bp
                  setCurrentBreakpoint(bp)
                }}
                isResizable={false}
              >
                {filteredDashboards.map((d, index) => (
                  <div key={d.id} data-grid={getCardLayout(d.id, index)}>
                    {d.cardType === 'stage-breakdown' ? (
                        <EfficiencyStageCard
                           dashboard={d}
                           stats={statsById[d.id] ?? null}
                           loading={!!loadingById[d.id]}
                           error={errorById[d.id] ?? null}
                           windowMode={windowConfig.mode}
                           windowValue={windowConfig.value}
                           onRefresh={() => fetchStats(d, true)}
                           onConfigureAlert={() => openAlertManagerForDashboard(d)}
                           onDelete={() => handleRemoveDashboard(d.id)}
                           onRename={(newName) => handleRenameDashboard(d.id, newName)}
                        />
                    ) : d.cardType === 'efficiency' ? (
                        <EfficiencyCard
                          dashboard={d}
                          stats={statsById[d.id] ?? null}
                          loading={!!loadingById[d.id]}
                          error={errorById[d.id] ?? null}
                          windowMode={windowConfig.mode}
                          windowValue={windowConfig.value}
                          onRefresh={() => fetchStats(d, true)}
                          onConfigureAlert={() => openAlertManagerForDashboard(d)}
                          onDelete={() => handleRemoveDashboard(d.id)}
                          onRename={(newName) => handleRenameDashboard(d.id, newName)}
                        />
                    ) : (
                        <DashboardCard
                          dashboard={d}
                          stats={statsById[d.id] ?? null}
                          loading={!!loadingById[d.id]}
                          error={errorById[d.id] ?? null}
                          windowMode={windowConfig.mode}
                          windowValue={windowConfig.value}
                          onRefresh={() => fetchStats(d, true)}
                          onConfigureAlert={() => openAlertManagerForDashboard(d)}
                          onDelete={() => handleRemoveDashboard(d.id)}
                          onRename={(newName) => handleRenameDashboard(d.id, newName)}
                        />
                    )}
                  </div>
                ))}
              </ResponsiveGridLayout>
                )
              })()}
            </div>
          </div>
          </>
        )}

        {activeAlertDashboard && (
          <div className={alertManager.open ? 'alert-manager-overlay alert-manager-overlay-open' : 'alert-manager-overlay'}>
            <div className={isCreatingAlert ? 'alert-manager alert-manager-shifted' : 'alert-manager'}>
              <div className="alert-manager-header">
                <div className="alert-manager-header-main">
                  <div className="alert-manager-pipeline-name">{activeAlertDashboard.name}</div>
                  <div className="alert-manager-title-row">
                    <div>
                      <div className="alert-manager-title">Alerts</div>
                      <div className="alert-manager-subtitle">Manage alerts for this pipeline.</div>
                    </div>
                    {isCreatingAlert ? (
                      <button
                        type="button"
                        className="btn-secondary alert-add-btn"
                        onClick={handleCancelCreateAlert}
                        style={{
                          background: 'linear-gradient(135deg, rgba(250, 250, 210, 0.02), rgba(161, 98, 7, 0.08))',
                          borderColor: 'rgba(234, 179, 8, 0.25)',
                          color: '#d4af37',
                        }}
                      >
                        <span>Cancel</span>
                      </button>
                    ) : (
                      <button type="button" className="btn-secondary alert-add-btn" onClick={handleStartCreateAlert}>
                        <span className="alert-add-icon">+</span>
                        <span>New alert</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
              {/* Local-only alert mute banner — yellow tone */}
              {isLocalEnv && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  padding: '8px 16px',
                  background: 'linear-gradient(135deg, rgba(234, 179, 8, 0.06), rgba(234, 179, 8, 0.14))',
                  borderBottom: '1px solid rgba(234, 179, 8, 0.25)',
                  fontSize: '12px',
                  color: '#facc15',
                }}>
                  <span style={{ fontSize: '14px' }}>{alertsMuted ? '🔇' : '🔔'}</span>
                  <span style={{ flex: 1 }}>
                    {alertsMuted
                      ? 'Alerts are MUTED locally — scheduler will not send alerts. Test alerts still work.'
                      : 'Alerts are ACTIVE locally — scheduler will send real alerts!'}
                  </span>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={handleToggleAlertMute}
                      disabled={alertsMuteSaving}
                      style={{
                        padding: '3px 10px',
                        fontSize: '11px',
                        borderRadius: '4px',
                        border: '1px solid rgba(234, 179, 8, 0.4)',
                        background: alertsMuted
                          ? 'rgba(234, 179, 8, 0.15)'
                          : 'rgba(234, 179, 8, 0.15)',
                        color: '#facc15',
                        cursor: alertsMuteSaving ? 'not-allowed' : 'pointer',
                        opacity: alertsMuteSaving ? 0.6 : 1,
                        fontWeight: 600,
                      }}
                    >
                      {alertsMuteSaving ? '...' : alertsMuted ? 'Unmute' : 'Mute'}
                    </button>
                  )}
                </div>
              )}
              <div
                className={
                  isCreatingAlert ? 'alert-manager-body alert-manager-body-split' : 'alert-manager-body'
                }
              >
                <div className={isCreatingAlert ? 'alert-list-panel alert-list-panel-shifted' : 'alert-list-panel'}>
                  {activeAlerts.length === 0 ? (
                    <div className="alert-empty">No alerts configured yet.</div>
                  ) : (
                    <div className="alert-list">
                      {activeAlerts.map((alert, index) => {
                      const stats = statsById[activeAlertDashboard.id]
                      let link = stats?.pipelineUrl || 'https://dev.azure.com/your-org/YourProject/_build?definitionId=123'

                      if (alert.type === 'queue-duration') {
                        link = stats?.longestQueuedRunUrl || stats?.latestRunUrl || link
                      } else if (alert.type === 'run-duration') {
                        link = stats?.longestRunningRunUrl || stats?.latestRunUrl || link
                      }

                      let title = 'Queue Count'
                      if (alert.type === 'queue-duration') title = 'Queue Duration'
                      else if (alert.type === 'run-duration') title = 'Run Duration'
                      else if (alert.type === 'new-failure') title = 'Run Failure'
                      else if (alert.type === 'consecutive-failure') title = 'Consecutive Failures'
                      else if (alert.type === 'consecutive-failure-icm') title = 'Consecutive Failure'

                      let rowClass = 'alert-row alert-type-queue'
                      if (alert.type === 'run-duration') rowClass = 'alert-row alert-type-run'
                      else if (alert.type === 'new-failure') rowClass = 'alert-row alert-type-failure'
                      else if (alert.type === 'consecutive-failure' || alert.type === 'consecutive-failure-icm') rowClass = 'alert-row alert-type-failure'

                      const isFailure = alert.type === 'new-failure' || alert.type === 'consecutive-failure'
                      const isIcm = alert.type === 'consecutive-failure-icm'
                      const isAlertEnabled = alert.enabled !== false

                      return (
                        <div
                          key={`${alert.type}-${alert.threshold}-${alert.webhookUrl}-${index}`}
                          className={rowClass}
                          style={{ opacity: isAlertEnabled ? 1 : 0.45, transition: 'opacity 0.2s' }}
                        >
                          <div className="alert-row-main">
                            <div className="alert-row-title">
                              <span className="alert-row-dot" aria-hidden="true" style={undefined} />
                              <span>{title}</span>
                              {isIcm ? (
                                <span style={{ fontSize: '0.7em', marginLeft: '6px', background: '#3b82f6', color: 'white', padding: '1px 5px', borderRadius: '4px' }}>IcM</span>
                              ) : (
                                <span style={{ fontSize: '0.7em', marginLeft: '6px', background: '#4A154B', color: 'white', padding: '1px 5px', borderRadius: '4px' }}>Slack</span>
                              )}
                              {isAlertEnabled ? (
                                <span style={{ fontSize: '0.7em', marginLeft: '6px', background: 'rgba(34, 197, 94, 0.2)', color: '#4ade80', padding: '1px 5px', borderRadius: '4px', border: '1px solid rgba(34, 197, 94, 0.3)' }}>Active</span>
                              ) : (
                                <span style={{ fontSize: '0.7em', marginLeft: '6px', background: 'rgba(239, 68, 68, 0.2)', color: '#f87171', padding: '1px 5px', borderRadius: '4px', border: '1px solid rgba(239, 68, 68, 0.3)' }}>Disabled</span>
                              )}
                              {/* Enable/Disable toggle — inline next to label */}
                              <div
                                onClick={() => handleToggleAlert(activeAlertDashboard.id, index)}
                                title={isAlertEnabled ? 'Click to disable this alert' : 'Click to enable this alert'}
                                style={{
                                  width: '32px',
                                  height: '17px',
                                  borderRadius: '9px',
                                  background: isAlertEnabled ? '#22c55e' : '#475569',
                                  cursor: isAdmin ? 'pointer' : 'not-allowed',
                                  position: 'relative',
                                  transition: 'background 0.2s',
                                  flexShrink: 0,
                                  marginLeft: '6px',
                                  boxShadow: isAlertEnabled ? '0 0 6px rgba(34, 197, 94, 0.3)' : 'none',
                                  opacity: isAlertEnabled ? 1 : 0.9
                                }}
                              >
                                <div style={{
                                  width: '13px',
                                  height: '13px',
                                  borderRadius: '50%',
                                  background: 'white',
                                  position: 'absolute',
                                  top: '2px',
                                  left: isAlertEnabled ? '17px' : '2px',
                                  transition: 'left 0.2s',
                                  boxShadow: '0 1px 2px rgba(0,0,0,0.3)'
                                }} />
                              </div>
                            </div>
                            <div style={{ marginTop: '0.25rem', display: 'flex', flexWrap: 'wrap' }}>
                              {alert.type !== 'new-failure' && (
                                <span className="alert-row-badge alert-row-badge-threshold">
                                  Threshold: &gt;= {alert.threshold}
                                  {alert.type === 'queue-duration' || alert.type === 'run-duration' ? ' min' : ''}
                                </span>
                              )}
                              <span className="alert-row-badge alert-row-badge-branch">
                                Branch:{' '}
                                {alert.branch === 'main'
                                  ? 'Main'
                                  : alert.branch === 'pr'
                                  ? 'PR'
                                  : alert.branch === 'merge-queue'
                                  ? 'Merge Queue'
                                  : 'All'}
                              </span>
                              <span className="alert-row-badge alert-row-badge-interval">
                                Interval: {alert.cooldownHours && alert.cooldownHours > 0 ? `${alert.cooldownHours} h` : 'no limit'}
                              </span>
                            </div>

                            {/* IcM Info */}
                            {isIcm && (
                                <div style={{ marginTop: '0.75rem', display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.85rem', flexWrap: 'wrap' }}>
                                    <div style={{
                                        display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: '4px',
                                        background: 'rgba(59, 130, 246, 0.15)', color: '#bfdbfe', border: '1px solid rgba(59, 130, 246, 0.3)'
                                    }}>
                                        <span style={{ fontWeight: 600, marginRight: '6px', opacity: 0.8 }}>Routing:</span>
                                        {alert.icmRoutingId ? alert.icmRoutingId.split('/').pop() : 'Default'}
                                    </div>
                                    <div style={{
                                        display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: '4px',
                                        background: 'rgba(59, 130, 246, 0.15)', color: '#bfdbfe', border: '1px solid rgba(59, 130, 246, 0.3)'
                                    }}>
                                        <span style={{ fontWeight: 600, marginRight: '6px', opacity: 0.8 }}>Sev:</span>
                                        {alert.icmSeverity ?? 2}
                                    </div>
                                </div>
                            )}

                            {/* Owner Info — inline editable */}
                            {(isFailure || isIcm) && (() => {
                                const dId = activeAlertDashboard.id
                                const ownerKey = `${dId}::${index}::primaryOwner`
                                const backupKey = `${dId}::${index}::backupOwner`
                                const isEditingOwner = editingOwnerField === ownerKey
                                const isEditingBackup = editingOwnerField === backupKey

                                return (
                                <div style={{ marginTop: '0.75rem', display: 'flex', gap: '8px', alignItems: 'center', fontSize: '0.85rem', flexWrap: 'wrap' }}>
                                    {/* Primary Owner */}
                                    {isEditingOwner ? (
                                      <div style={{
                                        display: 'inline-flex', alignItems: 'center', padding: '1px 4px', borderRadius: '4px',
                                        background: 'rgba(59, 130, 246, 0.25)', border: '1px solid rgba(59, 130, 246, 0.5)'
                                      }}>
                                        <span style={{ fontWeight: 600, marginRight: '6px', opacity: 0.8, color: '#60a5fa', fontSize: '0.85rem' }}>Owner:</span>
                                        <input
                                          autoFocus
                                          style={{
                                            background: 'transparent', border: 'none', outline: 'none', color: '#60a5fa',
                                            fontSize: '0.85rem', width: '180px', padding: '1px 2px'
                                          }}
                                          value={editingOwnerValue}
                                          onChange={(e) => setEditingOwnerValue(e.target.value)}
                                          onBlur={commitOwnerFieldEdit}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') commitOwnerFieldEdit()
                                            if (e.key === 'Escape') cancelOwnerFieldEdit()
                                          }}
                                          placeholder="owner@example.com"
                                        />
                                      </div>
                                    ) : (
                                      <div
                                        onClick={() => startEditingOwnerField(dId, index, 'primaryOwner', alert.primaryOwner || '')}
                                        title="Click to edit primary owner"
                                        style={{
                                          display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: '4px',
                                          background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)',
                                          cursor: 'pointer', transition: 'background 0.15s'
                                        }}
                                        onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(59, 130, 246, 0.3)'}
                                        onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(59, 130, 246, 0.15)'}
                                      >
                                        <span style={{ fontWeight: 600, marginRight: '6px', opacity: 0.8 }}>Owner:</span>
                                        <span>{alert.primaryOwner || <span style={{ opacity: 0.5, fontStyle: 'italic' }}>click to set</span>}</span>
                                        <span style={{ marginLeft: '6px', opacity: 0.4, fontSize: '0.7rem' }}>✎</span>
                                      </div>
                                    )}
                                    {/* Backup Owner */}
                                    {isEditingBackup ? (
                                      <div style={{
                                        display: 'inline-flex', alignItems: 'center', padding: '1px 4px', borderRadius: '4px',
                                        background: 'rgba(100, 116, 139, 0.25)', border: '1px solid rgba(100, 116, 139, 0.5)'
                                      }}>
                                        <span style={{ fontWeight: 600, marginRight: '6px', opacity: 0.8, color: '#94a3b8', fontSize: '0.85rem' }}>Backup:</span>
                                        <input
                                          autoFocus
                                          style={{
                                            background: 'transparent', border: 'none', outline: 'none', color: '#94a3b8',
                                            fontSize: '0.85rem', width: '180px', padding: '1px 2px'
                                          }}
                                          value={editingOwnerValue}
                                          onChange={(e) => setEditingOwnerValue(e.target.value)}
                                          onBlur={commitOwnerFieldEdit}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter') commitOwnerFieldEdit()
                                            if (e.key === 'Escape') cancelOwnerFieldEdit()
                                          }}
                                          placeholder="backup@example.com"
                                        />
                                      </div>
                                    ) : (
                                      <div
                                        onClick={() => startEditingOwnerField(dId, index, 'backupOwner', alert.backupOwner || '')}
                                        title="Click to edit backup owner"
                                        style={{
                                          display: 'inline-flex', alignItems: 'center', padding: '2px 8px', borderRadius: '4px',
                                          background: 'rgba(100, 116, 139, 0.15)', color: '#94a3b8', border: '1px solid rgba(100, 116, 139, 0.3)',
                                          cursor: 'pointer', transition: 'background 0.15s'
                                        }}
                                        onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(100, 116, 139, 0.3)'}
                                        onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(100, 116, 139, 0.15)'}
                                      >
                                        <span style={{ fontWeight: 600, marginRight: '6px', opacity: 0.8 }}>Backup:</span>
                                        <span>{alert.backupOwner || <span style={{ opacity: 0.5, fontStyle: 'italic' }}>click to set</span>}</span>
                                        <span style={{ marginLeft: '6px', opacity: 0.4, fontSize: '0.7rem' }}>✎</span>
                                      </div>
                                    )}
                                </div>
                                )
                            })()}

                            {alert.history && alert.history.length > 0 && (
                              <div className="alert-history" style={{ marginTop: '12px', fontSize: '0.8rem' }}>
                                <div style={{ fontWeight: '600', marginBottom: '8px', color: '#94a3b8' }}>Delivery Record</div>
                                <div style={{ maxHeight: '150px', overflowY: 'auto', background: 'transparent', padding: '0 0 2px 0', borderRadius: '4px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                  {alert.history
                                    .slice()
                                    // Remove reverse() to show latest first (since server unshifts)
                                    .map((h, i) => (
                                      <div
                                        key={i}
                                        onClick={() => h.payload && setSelectedHistoryPayload(h.payload)}
                                        title={h.payload ? "Click to view full payload" : undefined}
                                        style={{
                                          display: 'flex',
                                          justifyContent: 'space-between',
                                          gap: '8px',
                                          color: h.success ? '#cbd5e1' : '#f87171',
                                          fontFamily: 'monospace',
                                          cursor: h.payload ? 'pointer' : 'default',
                                          alignItems: 'center',
                                          background: h.payload ? 'rgba(51, 65, 85, 0.4)' : 'rgba(30, 41, 59, 0.4)',
                                          padding: '6px 8px',
                                          borderRadius: '4px',
                                          border: '1px solid rgba(71, 85, 105, 0.3)',
                                          transition: 'background 0.2s',
                                        }}
                                        onMouseEnter={(e) => {
                                           if (h.payload) e.currentTarget.style.background = 'rgba(51, 65, 85, 0.7)';
                                        }}
                                        onMouseLeave={(e) => {
                                           if (h.payload) e.currentTarget.style.background = 'rgba(51, 65, 85, 0.4)';
                                        }}
                                      >
                                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                            <span style={{
                                                minWidth: '6px',
                                                height: '6px',
                                                borderRadius: '50%',
                                                background: h.success ? '#4ade80' : '#f87171',
                                                display: 'inline-block'
                                            }} />
                                            <span style={{ minWidth: '80px', fontWeight: 600, display: 'flex', flexDirection: 'column' }}>
                                              {h.runNumber && h.runLink && (
                                                  <a
                                                  href={h.runLink}
                                                  target="_blank"
                                                  rel="noreferrer"
                                                  style={{ color: '#60a5fa', textDecoration: 'none', fontSize: '11px' }}
                                                  onClick={(e) => e.stopPropagation()}
                                                  onMouseEnter={(e) => e.currentTarget.style.textDecoration = 'underline'}
                                                  onMouseLeave={(e) => e.currentTarget.style.textDecoration = 'none'}
                                                  >
                                                  Build #{h.runNumber}
                                                  </a>
                                              )}
                                              <span style={{ fontSize: '10px', opacity: 0.7 }}>
                                                {new Date(h.timestamp).toLocaleString(undefined, {
                                                month: 'numeric',
                                                day: 'numeric',
                                                hour: 'numeric',
                                                minute: 'numeric',
                                                })}
                                              </span>
                                            </span>
                                            {h.isTest && (
                                              <span style={{
                                                  fontSize: '0.65rem',
                                                  background: 'rgba(56, 189, 248, 0.15)',
                                                  color: '#38bdf8',
                                                  border: '1px solid rgba(56, 189, 248, 0.3)',
                                                  padding: '0 4px',
                                                  borderRadius: '3px',
                                                  fontWeight: 500
                                              }}>
                                                TEST
                                              </span>
                                            )}
                                        </div>

                                        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                                            {h.runNumber && (
                                                <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>
                                                    {new Date(h.timestamp).toLocaleString([], { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            )}
                                            <span style={{
                                                fontSize: '0.7rem',
                                                padding: '1px 5px',
                                                borderRadius: '3px',
                                                background: h.success ? 'rgba(74, 222, 128, 0.1)' : 'rgba(248, 113, 113, 0.1)',
                                                color: h.success ? '#4ade80' : '#f87171',
                                                border: `1px solid ${h.success ? 'rgba(74, 222, 128, 0.2)' : 'rgba(248, 113, 113, 0.2)'}`
                                             }}>
                                                {h.success ? 'SENT' : 'FAIL'}
                                            </span>
                                        </div>
                                      </div>
                                    ))}
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="alert-row-actions">
                            <>
                              <button
                                type="button"
                                className="alert-row-btn alert-row-btn-test"
                                onClick={() => handleTestAlert(alert, activeAlertDashboard.id)}
                                tabIndex={isCreatingAlert ? -1 : 0}
                              >
                                Test
                              </button>
                              <button
                                type="button"
                                className="alert-row-btn alert-row-btn-delete"
                                onClick={() => handleDeleteAlert(activeAlertDashboard.id, index)}
                                tabIndex={isCreatingAlert ? -1 : 0}
                              >
                                Delete
                              </button>
                            </>
                          </div>
                        </div>
                      )
                    })}
                    </div>
                  )}
                </div>

                <div className={isCreatingAlert ? 'alert-editor-panel alert-editor-panel-open' : 'alert-editor-panel'}>
                  <form
                    className="alert-editor"
                    onSubmit={handleSaveAlert}
                    style={{ visibility: isCreatingAlert ? 'visible' : 'hidden' }}
                  >
                    <div className="alert-editor-fields">
                      <div>
                        <div className="modal-field-label">Alert type</div>
                        <select
                          className="modal-input"
                          value={alertEditor.type}
                          onChange={(e) => {
                            const newType = e.target.value as AlertType;
                            setAlertEditor((prev) => ({
                              ...prev,
                              type: newType,
                              // Auto-fill defaults for IcM
                              icmRoutingId: (newType === 'consecutive-failure-icm' && !(prev as any).icmRoutingId) ? 'copilotapp://mobile_quality' : (prev as any).icmRoutingId
                            }))
                          }}
                        >
                          <option value="consecutive-failure-icm">Consecutive Failure</option>
                          <option value="new-failure">Run failure</option>
                          <option value="queue-duration">Queue duration</option>
                          <option value="run-duration">Run duration</option>
                          <option value="queue-count">Queue count</option>
                        </select>
                      </div>

                      {/* Extended Fields for Failure Alerts */}
                      {(alertEditor.type === 'new-failure' || alertEditor.type === 'consecutive-failure' || alertEditor.type === 'consecutive-failure-icm') && (
                        <>
                           <div>
                              <div className="modal-field-label">Primary Owner (Email)</div>
                              <input
                                className="modal-input"
                                placeholder="owner@example.com"
                                value={(alertEditor as any).primaryOwner || ''}
                                onChange={(e) =>
                                  setAlertEditor((prev) => ({
                                    ...prev,
                                    primaryOwner: e.target.value,
                                  } as any))
                                }
                              />
                           </div>
                           <div>
                              <div className="modal-field-label">Backup Owner (Email)</div>
                              <input
                                className="modal-input"
                                placeholder="backup@example.com"
                                value={(alertEditor as any).backupOwner || ''}
                                onChange={(e) =>
                                  setAlertEditor((prev) => ({
                                    ...prev,
                                    backupOwner: e.target.value,
                                  } as any))
                                }
                              />
                           </div>
                        </>
                      )}

                      <div>
                        {alertEditor.type !== 'new-failure' && (
                          <>
                            <div className="modal-field-label">
                              {alertEditor.type === 'queue-duration'
                                ? 'Queue duration threshold (minutes)'
                                : alertEditor.type === 'run-duration'
                                ? 'Run duration threshold (minutes)'
                                : (alertEditor.type === 'consecutive-failure' || alertEditor.type === 'consecutive-failure-icm')
                                ? 'Consecutive runs (count)'
                                : 'Queue count threshold (count)'}
                            </div>
                            <input
                              className="modal-input"
                              type="number"
                              min="1"
                              placeholder={
                                alertEditor.type === 'queue-duration' || alertEditor.type === 'run-duration'
                                  ? 'e.g. 30'
                                  : 'e.g. 5'
                              }
                              value={alertEditor.threshold}
                              onChange={(e) =>
                                setAlertEditor((prev) => ({
                                  ...prev,
                                  threshold: e.target.value,
                                }))
                              }
                            />
                          </>
                        )}
                      </div>
                      <div>
                        <div className="modal-field-label">Target branch</div>
                        <select
                          className="modal-input"
                          value={alertEditor.branch}
                          onChange={(e) =>
                            setAlertEditor((prev) => ({
                              ...prev,
                              branch: e.target.value as BranchFilter,
                            }))
                          }
                        >
                          <option value="all">All</option>
                          <option value="main">Main</option>
                          <option value="merge-queue">Merge queue</option>
                          <option value="pr">PR</option>
                        </select>
                      </div>
                      <div>
                        {alertEditor.type === 'consecutive-failure-icm' ? (
                            <div>
                                <div className="modal-field-label">IcM Routing ID</div>
                                <input
                                    className="modal-input"
                                    placeholder="copilotapp://mobile_quality"
                                    value={(alertEditor as any).icmRoutingId || ''}
                                    defaultValue="copilotapp://mobile_quality"
                                    onChange={(e) =>
                                        setAlertEditor((prev) => ({
                                            ...prev,
                                            icmRoutingId: e.target.value,
                                        }))
                                    }
                                />
                                <div className="modal-field-label" style={{marginTop: '0.4rem'}}>Severity</div>
                                <input
                                    className="modal-input"
                                    type="number"
                                    min="0"
                                    max="4"
                                    placeholder="2"
                                    value={(alertEditor as any).icmSeverity || 2}
                                    onChange={(e) =>
                                        setAlertEditor((prev) => ({
                                            ...prev,
                                            icmSeverity: parseInt(e.target.value) || 2,
                                        }))
                                    }
                                />
                                <div className="modal-field-label" style={{marginTop: '0.4rem'}}>IcM Connector Key (Secret)</div>
                                <input
                                    className="modal-input"
                                    type="password"
                                    placeholder="Enter Key..."
                                    value={(alertEditor as any).icmKey || ''}
                                    onChange={(e) =>
                                        setAlertEditor((prev) => ({
                                            ...prev,
                                            icmKey: e.target.value,
                                        }))
                                    }
                                />
                            </div>
                        ) : (
                          <>
                            <div className="modal-field-label">Webhook URL</div>
                            <input
                              className="modal-input"
                              placeholder="https://example.com/webhook"
                              value={alertEditor.webhookUrl}
                              onChange={(e) =>
                                setAlertEditor((prev) => ({
                                  ...prev,
                                  webhookUrl: e.target.value,
                                }))
                              }
                            />
                          </>
                        )}
                        <div className="modal-field-label" style={{ marginTop: '0.4rem' }}>Trigger interval (hours, optional)</div>
                        <input
                          className="modal-input"
                          type="number"
                          min="0"
                          placeholder="e.g. 2"
                          value={alertEditor.cooldownHours}
                          onChange={(e) =>
                            setAlertEditor((prev) => ({
                              ...prev,
                              cooldownHours: e.target.value,
                            }))
                          }
                        />
                        <div className="alert-payload-code">
                          <pre>
{(alertEditor.type === 'new-failure' || alertEditor.type === 'consecutive-failure') ? (() => {
  const isGHA = activeAlertDashboard?.source === 'github' || (activeAlertDashboard?.orgUrl || '').includes('github.com');
  let adoOrg = 'your-org';
  try { adoOrg = activeAlertDashboard?.orgUrl ? new URL(activeAlertDashboard.orgUrl).pathname.split('/').filter(Boolean)[0] : 'your-org'; } catch { /* fallback */ }
  const sampleLink = isGHA
    ? 'https://github.com/org/repo/actions/runs/123'
    : `https://dev.azure.com/${adoOrg}/${activeAlertDashboard?.project || 'YourProject'}/_build/results?buildId=123`;
  const sampleRepo = isGHA ? 'org/repo' : `${activeAlertDashboard?.project || 'YourProject'}/${activeAlertDashboard?.name || 'Pipeline'}`;
  const pipelineName = activeAlertDashboard?.name || (isGHA ? 'GitHub Pipeline Name' : 'ADO Pipeline Name');
  const isIos = (activeAlertDashboard?.orgUrl || '').toLowerCase().includes('ios') || (activeAlertDashboard?.name || '').toLowerCase().includes('ios') || (activeAlertDashboard?.definitionId || '').toLowerCase().includes('ios');
  return `{
  "link": "${sampleLink}",
  "pipeline": "${pipelineName}",
  "backup_owner": "${(alertEditor as any).backupOwner || 'backup@example.com'}",
  "html_url": "${sampleLink}",
  "platform": "${isIos ? 'iOS' : 'Android'}",
  "workflow_name": "${pipelineName}",
  "primary_owner": "${(alertEditor as any).primaryOwner || 'owner@example.com'}",
  "consecutive_failures": "1",
  "head_branch": "main",
  "repository": "${sampleRepo}",
  "conclusion": "failure",
  "emoji": "${isIos ? ':ios:' : ':android:'}"
}`;
})() : (alertEditor.type === 'consecutive-failure-icm' ? `POST https://icmcustomconnector.azure-api.net/copilotapp/Custom/createIncident
Headers:
  Content-Type: application/json
  ocp-apim-subscription-key: ${(alertEditor as any).icmKey ? '***' : '${ICM_KEY}'}

Body:
{
    "data": {
        "description_title": "Consecutive Failures - ${(activeAlertDashboard?.name || 'Pipeline')} [- ${(alertEditor.branch || 'all')}]",
        "metric_alert": "Pipeline: ${(activeAlertDashboard?.name || 'Pipeline')}\\nDate: YYYY-MM-DD\\nConsecutive Failures: ${alertEditor.threshold || 3}\\n\\n[Failed Builds Info...]\\n\\nAlert triggered by build: {build_url}"
    },
    "severity": ${(alertEditor as any).icmSeverity || 2},
    "routing_id": "${(alertEditor as any).icmRoutingId || 'copilotapp://mobile_quality'}"
}` : `{
  "link": "https://dev.azure.com/your-org/YourProject/_build?definitionId=123",
  "pipeline": "${activeAlertDashboard?.name || 'Your Pipeline Name'}",
  "reason": "${alertSampleReason}"
}`)}
                          </pre>
                        </div>
                      </div>
                    </div>
                    <div className="alert-editor-actions">
                      <button type="submit">Save alert</button>
                    </div>
                  </form>
                </div>
              </div>
            </div>
          </div>
        )}

        {showAdminModal && (
          <div className={`modal-backdrop ${adminModalClosing ? 'closing' : ''}`} onClick={closeAdminModal}>
            <div className={`modal ${adminModalClosing ? 'closing' : ''}`} onClick={(e) => e.stopPropagation()} style={{ paddingBottom: '2rem', maxWidth: '500px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.5rem', paddingBottom: '1.5rem', borderBottom: '1px solid #334155' }}>
                  <div style={{
                       width: '80px',
                       height: '80px',
                       borderRadius: '50%',
                       border: '2px solid #475569',
                       display: 'flex',
                       alignItems: 'center',
                       justifyContent: 'center',
                       marginBottom: '1rem',
                       overflow: 'hidden'
                  }}>
                      {userEmail ? generateCartoonAvatar(userEmail) : (
                        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      )}
                  </div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: '#f1f5f9' }}>{userEmail || 'Guest'}</div>
                  <div style={{
                      marginTop: '0.5rem',
                      padding: '0.25rem 0.75rem',
                      borderRadius: '9999px',
                      backgroundColor: isAdmin ? 'rgba(59, 130, 246, 0.2)' : 'rgba(148, 163, 184, 0.2)',
                      color: isAdmin ? '#60a5fa' : '#94a3b8',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      border: `1px solid ${isAdmin ? 'rgba(59, 130, 246, 0.4)' : 'rgba(148, 163, 184, 0.4)'}`
                  }}>
                      {isAdmin ? 'Admin' : 'Viewer'}
                  </div>
              </div>

              <div className="modal-title" style={{ fontSize: '1rem', marginBottom: '1rem', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Admins</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(80px, 1fr))', gap: '1rem', marginTop: '1rem', maxHeight: '300px', overflowY: 'auto' }}>
                {adminEmails.map((email) => {
                   return (
                     <div key={email} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
                       <div style={{
                         width: '48px',
                         height: '48px',
                         borderRadius: '50%',
                         display: 'flex',
                         alignItems: 'center',
                         justifyContent: 'center',
                         marginBottom: '0.5rem',
                         border: '2px solid rgba(255,255,255,0.1)',
                         overflow: 'hidden'
                       }}>
                         {generateCartoonAvatar(email)}
                       </div>
                       <div style={{ fontSize: '0.75rem', color: '#cbd5e1', wordBreak: 'break-all', maxWidth: '100%' }}>
                         {email.split('@')[0]}
                       </div>
                     </div>
                   );
                })}
                {adminEmails.length === 0 && <div style={{ color: '#94a3b8', fontStyle: 'italic', gridColumn: '1/-1', textAlign: 'center' }}>No admins found or failed to load.</div>}
              </div>
              <div style={{ marginTop: '2rem', paddingTop: '1rem', borderTop: '1px solid #334155', fontSize: '0.8rem', color: '#94a3b8', textAlign: 'center' }}>
                 Want to contribute? Contact <br/><a href="mailto:demo-owner@sample.dev" style={{ color: '#60a5fa', textDecoration: 'none' }}>demo-owner@sample.dev</a>
              </div>
               <div className="modal-actions" style={{ marginTop: '1rem' }}>
                  <button type="button" className="btn-secondary" onClick={closeAdminModal}>
                    Close
                  </button>
                </div>
            </div>
          </div>
        )}

        {selectedHistoryPayload && (
          <div className={`modal-backdrop ${historyPayloadClosing ? 'closing' : ''}`} onClick={closeHistoryPayload}>
            <div className={`modal ${historyPayloadClosing ? 'closing' : ''}`} onClick={(e) => e.stopPropagation()} style={{ maxWidth: '600px', width: '90%' }}>
              <div className="modal-title">Alert Payload</div>
              <div className="modal-subtitle">Full JSON payload delivered to webhook</div>
              <div
                className="alert-payload-code"
                style={{
                  maxHeight: '400px',
                  overflow: 'auto',
                  padding: '1rem',
                  fontSize: '0.85rem'
                }}
              >
                <pre>{JSON.stringify(selectedHistoryPayload, null, 2)}</pre>
              </div>
              <div className="modal-actions" style={{ marginTop: '1rem' }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={closeHistoryPayload}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {newDashboard.open && (
          <div className={`modal-backdrop ${newDashboardClosing ? 'closing' : ''}`} onClick={closeNewDashboardModal}>
            <div className={`modal ${newDashboardClosing ? 'closing' : ''}`} onClick={(e) => e.stopPropagation()}>
              <div className="modal-title">New Card</div>
              <form className="modal-form" onSubmit={handleCreateDashboard}>
                <div>
                  <div className="modal-field-label">Source</div>
                  <div style={{ display: 'flex', gap: '1rem', marginTop: '0.25rem', marginBottom: '1rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', color: '#e2e8f0', fontSize: '0.9rem' }}>
                      <input
                        type="radio"
                        name="source"
                        value="ado"
                        checked={newDashboard.source !== 'github'}
                        onChange={() => setNewDashboard((prev) => ({ ...prev, source: 'ado' }))}
                      />
                      Azure DevOps
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', color: '#e2e8f0', fontSize: '0.9rem' }}>
                      <input
                        type="radio"
                        name="source"
                        value="github"
                        checked={newDashboard.source === 'github'}
                        onChange={() => setNewDashboard((prev) => ({ ...prev, source: 'github', cardType: 'standard' }))}
                      />
                      GitHub
                    </label>
                  </div>
                </div>

                <div>
                  <div className="modal-field-label">Pipeline name</div>
                  <input
                    className="modal-input"
                    placeholder="e.g. MobileApps - PR Validation"
                    value={newDashboard.name}
                    onChange={(e) => setNewDashboard((prev) => ({ ...prev, name: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="modal-field-label">
                    {newDashboard.source === 'github' ? 'Workflow URL' : 'Definition ID'}
                  </div>
                  <input
                    className="modal-input"
                    placeholder={newDashboard.source === 'github' ? 'https://github.com/org/repo/actions/workflows/main.yml' : 'e.g. 50210'}
                    value={newDashboard.definitionId}
                    onChange={(e) => setNewDashboard((prev) => ({ ...prev, definitionId: e.target.value }))}
                  />
                </div>
                <div>
                  <div className="modal-field-label">Card Type</div>
                  <div style={{ display: 'flex', gap: '1rem', marginTop: '0.25rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', color: '#e2e8f0', fontSize: '0.9rem' }}>
                      <input
                        type="radio"
                        name="cardType"
                        value="standard"
                        checked={newDashboard.cardType === 'standard' || !newDashboard.cardType}
                        onChange={() => setNewDashboard((prev) => ({ ...prev, cardType: 'standard' }))}
                      />
                      Standard
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', color: '#e2e8f0', fontSize: '0.9rem' }}>
                      <input
                        type="radio"
                        name="cardType"
                        value="efficiency"
                        checked={newDashboard.cardType === 'efficiency'}
                        onChange={() => setNewDashboard((prev) => ({ ...prev, cardType: 'efficiency' }))}
                      />
                      Efficiency
                    </label>
                    {ENABLE_STAGE_BREAKDOWN && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', color: '#e2e8f0', fontSize: '0.9rem' }}>
                      <input
                        type="radio"
                        name="cardType"
                        value="stage-breakdown"
                        checked={newDashboard.cardType === 'stage-breakdown'}
                        onChange={() => setNewDashboard((prev) => ({ ...prev, cardType: 'stage-breakdown' }))}
                      />
                      Stage Breakdown
                    </label>
                    )}
                  </div>
                </div>
                <div className="modal-url-preview">
                  {newDashboard.source === 'github' ? (
                    <span style={{ color: '#aaa', fontSize: '0.85rem' }}>GitHub Actions workflows.</span>
                  ) : (
                    <>
                      {ORG_URL}/
                      {PROJECT}/_build?definitionId={newDashboard.definitionId || '<id>'}
                    </>
                  )}
                </div>
                <div className="modal-actions">
                  <button type="button" className="btn-secondary" onClick={closeNewDashboardModal}>
                    Cancel
                  </button>
                  <button type="submit">Create</button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* GitHub Rate Limit Badge - Fixed to bottom right corner */}
      <RateLimitBadge data={rateLimitData} hasError={rateLimitError} />

      {/* GitHub App Auth Alert Configuration Modal */}
      {showAuthAlertModal && (
        <div
          className={authAlertModalClosing ? 'modal-backdrop modal-backdrop-closing' : 'modal-backdrop'}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setAuthAlertModalClosing(true)
              setTimeout(() => {
                setShowAuthAlertModal(false)
                setAuthAlertModalClosing(false)
              }, 200)
            }
          }}
          style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 10000,
            animation: authAlertModalClosing ? 'fadeOut 0.2s ease' : 'fadeIn 0.2s ease'
          }}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #1e293b, #0f172a)',
              border: '1px solid #334155',
              borderRadius: '16px',
              padding: '2rem',
              minWidth: '480px',
              maxWidth: '560px',
              maxHeight: '85vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px rgba(0,0,0,0.5)',
              animation: authAlertModalClosing ? 'slideDown 0.2s ease' : 'slideUp 0.2s ease'
            }}
          >
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
              <div>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#f1f5f9', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <svg viewBox="0 0 16 16" width="20" height="20" fill="#f1f5f9">
                    <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
                  </svg>
                  GitHub App Auth Alert
                </div>
              </div>
              <button
                onClick={() => {
                  setAuthAlertModalClosing(true)
                  setTimeout(() => {
                    setShowAuthAlertModal(false)
                    setAuthAlertModalClosing(false)
                  }, 200)
                }}
                style={{
                  background: 'none', border: 'none', color: '#64748b', cursor: 'pointer',
                  fontSize: '1.25rem', lineHeight: 1, padding: '4px'
                }}
              >✕</button>
            </div>

            {/* Auth Health Status */}
            <div style={{
              padding: '0.75rem 1rem', borderRadius: '10px', marginBottom: '1.25rem',
              background: authHealthLoading
                ? 'rgba(100, 116, 139, 0.15)'
                : authHealthStatus?.healthy
                ? 'rgba(34, 197, 94, 0.1)'
                : 'rgba(239, 68, 68, 0.1)',
              border: `1px solid ${authHealthLoading ? 'rgba(100, 116, 139, 0.3)' : authHealthStatus?.healthy ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div style={{
                  width: '8px', height: '8px', borderRadius: '50%',
                  background: authHealthLoading ? '#64748b' : authHealthStatus?.healthy ? '#22c55e' : '#ef4444',
                  boxShadow: authHealthLoading ? 'none' : authHealthStatus?.healthy ? '0 0 6px #22c55e' : '0 0 6px #ef4444'
                }} />
                <span style={{ fontWeight: 600, fontSize: '0.9rem', color: authHealthLoading ? '#94a3b8' : authHealthStatus?.healthy ? '#4ade80' : '#f87171' }}>
                  {authHealthLoading ? 'Checking...' : authHealthStatus?.healthy ? 'GitHub App Auth: Healthy' : 'GitHub App Auth: Unhealthy'}
                </span>
              </div>
              {authHealthStatus?.error && (
                <div style={{ fontSize: '0.8rem', color: '#f87171', marginTop: '0.35rem', wordBreak: 'break-all' }}>
                  {authHealthStatus.error}
                </div>
              )}
              {authHealthStatus?.checkedAt && (
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem' }}>
                  Checked: {new Date(authHealthStatus.checkedAt).toLocaleTimeString()}
                </div>
              )}
              <button
                onClick={() => {
                  setAuthHealthLoading(true)
                  fetch('/api/github/auth-health')
                    .then(r => r.json())
                    .then(h => setAuthHealthStatus(h))
                    .catch(() => setAuthHealthStatus(null))
                    .finally(() => setAuthHealthLoading(false))
                }}
                style={{
                  marginTop: '0.5rem', padding: '3px 10px', fontSize: '0.75rem',
                  background: 'rgba(100, 116, 139, 0.2)', border: '1px solid rgba(100, 116, 139, 0.3)',
                  borderRadius: '6px', color: '#94a3b8', cursor: 'pointer'
                }}
              >
                Re-check
              </button>
            </div>

            {/* Configuration Form */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Enabled Toggle */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <label style={{ fontWeight: 600, color: '#e2e8f0', fontSize: '0.9rem' }}>Enable Auth Alert</label>
                <div
                  onClick={() => setAuthAlertConfig(prev => ({ ...prev, enabled: !prev.enabled }))}
                  style={{
                    width: '44px', height: '24px', borderRadius: '12px', cursor: 'pointer',
                    background: authAlertConfig.enabled ? '#22c55e' : '#475569',
                    transition: 'background 0.2s', position: 'relative',
                    boxShadow: authAlertConfig.enabled ? '0 0 8px rgba(34, 197, 94, 0.4)' : 'none'
                  }}
                >
                  <div style={{
                    width: '20px', height: '20px', borderRadius: '50%', background: 'white',
                    position: 'absolute', top: '2px',
                    left: authAlertConfig.enabled ? '22px' : '2px',
                    transition: 'left 0.2s',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.3)'
                  }} />
                </div>
              </div>

              {/* Slack Webhook URL */}
              <div>
                <label style={{ fontWeight: 600, color: '#e2e8f0', fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                  Slack Webhook URL
                </label>
                <input
                  type="url"
                  value={authAlertConfig.webhookUrl}
                  onChange={(e) => setAuthAlertConfig(prev => ({ ...prev, webhookUrl: e.target.value }))}
                  placeholder="https://hooks.slack.com/services/..."
                  style={{
                    width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(15, 23, 42, 0.6)', border: '1px solid #334155',
                    color: '#e2e8f0', fontSize: '0.85rem', outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  onFocus={(e) => e.currentTarget.style.borderColor = '#3b82f6'}
                  onBlur={(e) => e.currentTarget.style.borderColor = '#334155'}
                />
              </div>

              {/* Alert Cooldown */}
              <div>
                <label style={{ fontWeight: 600, color: '#e2e8f0', fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                  Alert Cooldown (minutes)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  value={authAlertConfig.intervalMinutes}
                  onChange={(e) => setAuthAlertConfig(prev => ({ ...prev, intervalMinutes: e.target.value === '' ? '' : parseInt(e.target.value) || '' }))}
                  style={{
                    width: '120px', padding: '0.5rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(15, 23, 42, 0.6)', border: '1px solid #334155',
                    color: '#e2e8f0', fontSize: '0.85rem', outline: 'none'
                  }}
                  onFocus={(e) => e.currentTarget.style.borderColor = '#3b82f6'}
                  onBlur={(e) => e.currentTarget.style.borderColor = '#334155'}
                />
                <span style={{ marginLeft: '0.5rem', fontSize: '0.8rem', color: '#64748b' }}>
                  (1 min ~ 1440 min)
                </span>
              </div>

              {/* Source */}
              <div>
                <label style={{ fontWeight: 600, color: '#e2e8f0', fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                  Source
                </label>
                <input
                  type="text"
                  value={authAlertConfig.source}
                  onChange={(e) => setAuthAlertConfig(prev => ({ ...prev, source: e.target.value }))}
                  style={{
                    width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(15, 23, 42, 0.6)', border: '1px solid #334155',
                    color: '#e2e8f0', fontSize: '0.85rem', outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  onFocus={(e) => e.currentTarget.style.borderColor = '#3b82f6'}
                  onBlur={(e) => e.currentTarget.style.borderColor = '#334155'}
                />
              </div>

              {/* Message */}
              <div>
                <label style={{ fontWeight: 600, color: '#e2e8f0', fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                  Message
                </label>
                <input
                  type="text"
                  value={authAlertConfig.message}
                  onChange={(e) => setAuthAlertConfig(prev => ({ ...prev, message: e.target.value }))}
                  style={{
                    width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(15, 23, 42, 0.6)', border: '1px solid #334155',
                    color: '#e2e8f0', fontSize: '0.85rem', outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  onFocus={(e) => e.currentTarget.style.borderColor = '#3b82f6'}
                  onBlur={(e) => e.currentTarget.style.borderColor = '#334155'}
                  placeholder="Optional custom message included in alerts"
                />
              </div>

              {/* Link */}
              <div>
                <label style={{ fontWeight: 600, color: '#e2e8f0', fontSize: '0.9rem', display: 'block', marginBottom: '0.35rem' }}>
                  Link
                </label>
                <input
                  type="text"
                  value={authAlertConfig.link}
                  onChange={(e) => setAuthAlertConfig(prev => ({ ...prev, link: e.target.value }))}
                  style={{
                    width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px',
                    background: 'rgba(15, 23, 42, 0.6)', border: '1px solid #334155',
                    color: '#e2e8f0', fontSize: '0.85rem', outline: 'none',
                    boxSizing: 'border-box'
                  }}
                  onFocus={(e) => e.currentTarget.style.borderColor = '#3b82f6'}
                  onBlur={(e) => e.currentTarget.style.borderColor = '#334155'}
                  placeholder="Optional link included in alerts"
                />
              </div>
            </div>

            {/* Test Result */}
            {authAlertTestResult && (
              <div style={{ marginTop: '1rem' }}>
                <div style={{
                  padding: '0.6rem 0.75rem', borderRadius: '8px',
                  background: authAlertTestResult.ok ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                  border: `1px solid ${authAlertTestResult.ok ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                  fontSize: '0.85rem',
                  color: authAlertTestResult.ok ? '#4ade80' : '#f87171'
                }}>
                  {authAlertTestResult.ok ? '✅ ' : '❌ '}{authAlertTestResult.message}
                </div>
                {authAlertTestResult.ok && authAlertTestResult.sentPayload && (
                  <div style={{
                    marginTop: '0.5rem', padding: '0.75rem', borderRadius: '8px',
                    background: 'rgba(15, 23, 42, 0.5)', border: '1px solid #1e293b',
                    fontFamily: 'monospace', fontSize: '0.75rem', color: '#94a3b8',
                    whiteSpace: 'pre-wrap', overflowX: 'auto', lineHeight: 1.6,
                    wordBreak: 'break-all'
                  }}>
                    <div style={{ fontSize: '0.8rem', color: '#64748b', marginBottom: '0.4rem', fontFamily: 'inherit' }}>Sent Request:</div>
{`POST ${authAlertConfig.webhookUrl}
Content-Type: application/json

${JSON.stringify(authAlertTestResult.sentPayload, null, 2)}`}
                  </div>
                )}
              </div>
            )}

            {/* Actions */}
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem', justifyContent: 'flex-end' }}>
              {/* Test Button */}
              <button
                onClick={async () => {
                  if (!authAlertConfig.webhookUrl) {
                    setAuthAlertTestResult({ ok: false, message: 'Please enter a Slack Webhook URL first.' })
                    return
                  }
                  setAuthAlertTesting(true)
                  setAuthAlertTestResult(null)
                  try {
                    const resp = await fetch('/api/github/auth-alert-test', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        webhookUrl: authAlertConfig.webhookUrl,
                        source: authAlertConfig.source,
                        message: authAlertConfig.message,
                        link: authAlertConfig.link
                      })
                    })
                    const data = await resp.json()
                    if (resp.ok) {
                      setAuthAlertTestResult({ ok: true, message: 'Test alert sent successfully.', sentPayload: data.payload })
                    } else {
                      setAuthAlertTestResult({ ok: false, message: data.error || `Failed (${resp.status})` })
                    }
                  } catch (e: any) {
                    setAuthAlertTestResult({ ok: false, message: e.message || 'Network error' })
                  } finally {
                    setAuthAlertTesting(false)
                  }
                }}
                disabled={authAlertTesting}
                style={{
                  padding: '0.5rem 1.25rem', borderRadius: '8px', fontWeight: 600,
                  fontSize: '0.85rem', cursor: authAlertTesting ? 'not-allowed' : 'pointer',
                  background: 'rgba(234, 179, 8, 0.15)', border: '1px solid rgba(234, 179, 8, 0.3)',
                  color: '#eab308', opacity: authAlertTesting ? 0.6 : 1
                }}
              >
                {authAlertTesting ? 'Sending...' : '🔔 Test'}
              </button>

              {/* Save Button */}
              <button
                onClick={async () => {
                  setAuthAlertSaving(true)
                  try {
                    const resp = await fetch('/api/github/auth-alert-config', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(authAlertConfig)
                    })
                    const data = await resp.json()
                    if (resp.ok) {
                      setAuthAlertTestResult({ ok: true, message: 'Configuration saved!' })
                      setTimeout(() => {
                        setAuthAlertModalClosing(true)
                        setTimeout(() => {
                          setShowAuthAlertModal(false)
                          setAuthAlertModalClosing(false)
                        }, 200)
                      }, 800)
                    } else {
                      setAuthAlertTestResult({ ok: false, message: data.error || 'Failed to save' })
                    }
                  } catch (e: any) {
                    setAuthAlertTestResult({ ok: false, message: e.message || 'Network error' })
                  } finally {
                    setAuthAlertSaving(false)
                  }
                }}
                disabled={authAlertSaving}
                style={{
                  padding: '0.5rem 1.25rem', borderRadius: '8px', fontWeight: 600,
                  fontSize: '0.85rem', cursor: authAlertSaving ? 'not-allowed' : 'pointer',
                  background: 'linear-gradient(135deg, #3b82f6, #2563eb)', border: 'none',
                  color: 'white', opacity: authAlertSaving ? 0.6 : 1,
                  boxShadow: '0 2px 8px rgba(59, 130, 246, 0.3)'
                }}
              >
                {authAlertSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmationDialog
        isOpen={dialogConfig.isOpen}
        title={dialogConfig.title}
        message={dialogConfig.message}
        onConfirm={dialogConfig.onConfirm}
        onCancel={closeDialog}
        isDanger={dialogConfig.isDanger}
        confirmLabel={dialogConfig.confirmLabel}
        hideCancel={dialogConfig.hideCancel}
      />

      <ReportDialog
        isOpen={reportDialogOpen}
        loading={reportLoading}
        data={reportData}
        onClose={() => setReportDialogOpen(false)}
      />

      <AlertOverviewDialog
        isOpen={alertOverviewOpen}
        dashboards={dashboards}
        onClose={() => setAlertOverviewOpen(false)}
        onOpenAlert={(d) => { alertOverviewWasOpenRef.current = true; setAlertOverviewOpen(false); openAlertManagerForDashboard(d) }}
        onToggleAlert={handleToggleAlert}
      />
    </div>
  )
}

interface DashboardCardProps {
  dashboard: PipelineDashboard
  stats: PipelineStats | null
  loading: boolean
  loadingStartTime?: number
  error: string | null
  windowMode?: RecentWindowMode
  windowValue?: number
  onRefresh: () => void
  onConfigureAlert: () => void
  onDelete: () => void
  onRename?: (newName: string) => void
}

// --- Alert Overview Dialog ---
function getAlertTypeLabel(type: AlertType): string {
  switch (type) {
    case 'queue-count': return 'Queue Count'
    case 'queue-duration': return 'Queue Duration'
    case 'significant-queuing': return 'Significant Queuing'
    case 'run-duration': return 'Run Duration'
    case 'new-failure': return 'Run Failure'
    case 'consecutive-failure': return 'Consecutive Failures'
    case 'consecutive-failure-icm': return 'Consecutive Failure (IcM)'
    default: return type
  }
}

function AlertOverviewDialog({
  isOpen,
  dashboards,
  onClose,
  onOpenAlert,
  onToggleAlert,
}: {
  isOpen: boolean
  dashboards: PipelineDashboard[]
  onClose: () => void
  onOpenAlert: (d: PipelineDashboard) => void
  onToggleAlert: (dashboardId: string, index: number) => void
}) {
  if (!isOpen) return null

  const pipelinesWithAlerts = dashboards.filter((d) => d.alerts && d.alerts.length > 0)
  const pipelinesWithoutAlerts = dashboards.filter((d) => (!d.alerts || d.alerts.length === 0) && d.cardType !== 'efficiency' && d.cardType !== 'stage-breakdown')
  const totalAlerts = pipelinesWithAlerts.reduce((sum, d) => sum + (d.alerts?.length ?? 0), 0)
  const activeAlerts = pipelinesWithAlerts.reduce(
    (sum, d) => sum + (d.alerts?.filter((a) => a.enabled !== false).length ?? 0),
    0,
  )

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog-container alert-overview-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>Alert Overview</span>
          <div style={{ display: 'flex', gap: '0.5rem', fontSize: '0.75rem' }}>
            <span style={{ color: '#4ade80' }}>{activeAlerts} active</span>
            <span style={{ color: '#64748b' }}>/</span>
            <span style={{ color: '#94a3b8' }}>{totalAlerts} total</span>
          </div>
        </div>
        <div className="dialog-body" style={{ padding: 0, maxHeight: '65vh', overflowY: 'auto' }}>
          {pipelinesWithAlerts.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>No alerts configured on any pipeline.</div>
          ) : (
            pipelinesWithAlerts.map((d) => (
              <div key={d.id} className="ao-pipeline">
                <div className="ao-pipeline-header">
                  <span className="ao-pipeline-name">{d.name}</span>
                  <button
                    type="button"
                    className="ao-edit-btn"
                    onClick={() => onOpenAlert(d)}
                    title="Edit alerts"
                  >
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                  </button>
                </div>
                <div className="ao-alert-list">
                  {d.alerts!.map((alert, i) => {
                    const enabled = alert.enabled !== false
                    const isIcm = alert.type === 'consecutive-failure-icm'
                    return (
                      <div key={i} className="ao-alert-row" style={{ opacity: enabled ? 1 : 0.45 }}>
                        <div
                          className="ao-toggle"
                          onClick={() => onToggleAlert(d.id, i)}
                          title={enabled ? 'Click to disable' : 'Click to enable'}
                          style={{ background: enabled ? '#22c55e' : '#475569' }}
                        >
                          <div className="ao-toggle-knob" style={{ left: enabled ? '15px' : '2px' }} />
                        </div>
                        <span className="ao-alert-type">{getAlertTypeLabel(alert.type)}</span>
                        {isIcm ? (
                          <span className="ao-badge ao-badge-icm">IcM</span>
                        ) : (
                          <span className="ao-badge ao-badge-slack">Slack</span>
                        )}
                        {alert.type !== 'new-failure' && (
                          <span className="ao-badge ao-badge-threshold">
                            &ge; {alert.threshold}{alert.type === 'queue-duration' || alert.type === 'run-duration' ? 'm' : ''}
                          </span>
                        )}
                        <span className="ao-badge ao-badge-branch">
                          {alert.branch === 'main' ? 'main' : alert.branch === 'pr' ? 'PR' : alert.branch === 'merge-queue' ? 'MQ' : 'all'}
                        </span>
                        {alert.cooldownHours && alert.cooldownHours > 0 && (
                          <span className="ao-badge ao-badge-cooldown">{alert.cooldownHours}h</span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ))
          )}
          {pipelinesWithoutAlerts.length > 0 && (
            <div className="ao-no-alerts-section">
              <div className="ao-no-alerts-label">No alerts configured</div>
              <div className="ao-no-alerts-list">
                {pipelinesWithoutAlerts.map((d) => (
                  <span key={d.id} className="ao-no-alert-chip" onClick={() => onOpenAlert(d)}>{d.name}</span>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className="dialog-footer">
          <button type="button" className="btn-secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

function processEfficiencyStats(runs: PipelineRun[], windowMode?: RecentWindowMode, windowValue?: number) {
  const statsMap = new Map<string, { runDurations: number[]; queueDurations: number[]; totalDurations: number[]; stages: Map<string, number[]> }>()
  // console.log('[App] processEfficiencyStats', { count: runs.length, mode: windowMode, val: windowValue })

  const sortedRuns = [...runs].sort((a, b) => {
    const dateA = new Date(a.startTime || a.queueTime || '')
    const dateB = new Date(b.startTime || b.queueTime || '')
    return dateA.getTime() - dateB.getTime()
  })

  sortedRuns.forEach((run) => {
    // Only count successful runs for efficiency
    const result = run.result ? run.result.toLowerCase() : ''

    // Support both ADO (succeeded) and GitHub (success)
    const isSuccess = result === 'succeeded' || result === 'partiallysucceeded' || result === 'success'
    if (!isSuccess) return

    // Use finishTime for bucketing if available, to match "Completed" view
    const dateStr = run.finishTime || run.startTime || run.queueTime
    if (!dateStr) return
    const date = new Date(dateStr)
    const key = `${date.getMonth() + 1}/${date.getDate()}`

    const start = run.startTime ? new Date(run.startTime) : null
    const finish = run.finishTime ? new Date(run.finishTime) : null
    const queue = run.queueTime ? new Date(run.queueTime) : null

    if (start && finish) {
        const runSeconds = Math.max(0, (finish.getTime() - start.getTime()) / 1000)
        // If queue time is missing or invalid (after start), assume 0
        const queueSeconds = queue && start.getTime() >= queue.getTime()
          ? (start.getTime() - queue.getTime()) / 1000
          : 0

        // Total is finish - queue. If no queue time, fallback to runSeconds
        const rawTotalSeconds = queue && finish.getTime() >= queue.getTime()
          ? (finish.getTime() - queue.getTime()) / 1000
          : runSeconds

        // ADO builds can have multiple attempts (retries) within the same build.
        // queueTime stays at the original queue time, but startTime updates to the latest attempt.
        // This inflates start-queue to include inter-attempt gaps, not real queue wait.
        // Filter these out to prevent skewing the Efficiency metrics.
        const likelyRetryGap = queueSeconds > 4 * 60 * 60

        const finalQueueSeconds = likelyRetryGap ? 0 : queueSeconds
        const finalTotalSeconds = likelyRetryGap ? runSeconds : rawTotalSeconds // If gap, use Run Duration as Total (ignoring the "wait")

        if (runSeconds >= 0) { // Allow 0 duration runs
            const entry: { runDurations: number[]; queueDurations: number[]; totalDurations: number[]; stages: Map<string, number[]> } = statsMap.get(key) || { runDurations: [], queueDurations: [], totalDurations: [], stages: new Map() }
            entry.runDurations.push(runSeconds)

            // Only record queue duration if it's not a retry gap
            if (!likelyRetryGap) {
                entry.queueDurations.push(finalQueueSeconds)
            }

            // For Total, we use the adjusted total (Run + 0 if gap, Run + Queue otherwise)
            entry.totalDurations.push(finalTotalSeconds)

            // Process stages
            if (run.stages) {
              run.stages.forEach(stage => {
                 const currentStageVals = entry.stages.get(stage.name) || []
                 currentStageVals.push(stage.duration)
                 entry.stages.set(stage.name, currentStageVals)
              })
            }

            statsMap.set(key, entry)
        }
    }
  })

  // Normalize / Backfill for 'days' mode
  if (windowMode === 'days' && windowValue && windowValue > 0) {
      const now = new Date();
      for (let i = windowValue - 1; i >= 0; i--) {
          const d = new Date();
          d.setDate(now.getDate() - i);
          const key = `${d.getMonth() + 1}/${d.getDate()}`;
          if (!statsMap.has(key)) {
              statsMap.set(key, { runDurations: [], queueDurations: [], totalDurations: [], stages: new Map() });
          }
      }
  }

  const allKeys = Array.from(statsMap.keys());
  allKeys.sort((a, b) => {
      const da = new Date(a + '/' + new Date().getFullYear());
      const db = new Date(b + '/' + new Date().getFullYear());
      return da.getTime() - db.getTime();
  });

  let finalKeys = allKeys;
  if (windowMode === 'days' && windowValue && windowValue > 0) {
      finalKeys = [];
      const now = new Date();
      for (let i = windowValue - 1; i >= 0; i--) {
          const d = new Date();
          d.setDate(now.getDate() - i);
          const key = `${d.getMonth() + 1}/${d.getDate()}`;
          finalKeys.push(key);
      }
  }

  const result = finalKeys.map((date) => {
     const data = statsMap.get(date) || { runDurations: [], queueDurations: [], totalDurations: [], stages: new Map() }
     const runDurations = data.runDurations
     const queueDurations = data.queueDurations || []
     const totalDurations = data.totalDurations || []

     const avg = runDurations.length ? runDurations.reduce((a: number, b: number) => a + b, 0) / runDurations.length : 0
     const queueAvg = queueDurations.length ? queueDurations.reduce((a: number, b: number) => a + b, 0) / queueDurations.length : 0
     const totalAvg = totalDurations.length ? totalDurations.reduce((a: number, b: number) => a + b, 0) / totalDurations.length : 0

     runDurations.sort((a, b) => a - b)
     queueDurations.sort((a, b) => a - b)
     totalDurations.sort((a, b) => a - b)

     const getP = (arr: number[], p: number) => {
         if (!arr.length) return 0;
         const idx = Math.ceil((p / 100) * arr.length) - 1
         return arr[Math.max(0, idx)]
     }

     // Calculate stage averages
     const stagesAvg: Record<string, number> = {}
     if (data.stages.size > 0) {
        data.stages.forEach((vals, name) => {
            const stageAvg = vals.reduce((a: number, b: number) => a + b, 0) / vals.length
            stagesAvg[name] = stageAvg
        })
     }

     return {
         date,
         avg, // This remains Run Avg for backward compat if any
         runAvg: avg, // Explicit run avg
         queueAvg,
         totalAvg,

         runP50: getP(runDurations, 50),
         runP75: getP(runDurations, 75),
         runP90: getP(runDurations, 90),

         queueP50: getP(queueDurations, 50),
         queueP75: getP(queueDurations, 75),
         queueP90: getP(queueDurations, 90),

         totalP50: getP(totalDurations, 50),
         totalP75: getP(totalDurations, 75),
         totalP90: getP(totalDurations, 90),

         p50: getP(runDurations, 50),
         p75: getP(runDurations, 75),
         p90: getP(runDurations, 90),

         count: runDurations.length,
         stages: stagesAvg
     }
  })
  // console.log('[App] processEfficiencyStats output data:', result)
  return result
}

function CardBackgroundIcon({ source }: { source?: 'ado' | 'github' }) {
  return (
    <div
      style={{
        position: 'absolute',
        bottom: '-15%',
        right: '-10%',
        width: '180px',
        height: '180px',
        opacity: source === 'github' ? 0.5 : 0.2,
        transform: 'rotate(-15deg)',
        pointerEvents: 'none',
        zIndex: 0,
        color: source === 'github' ? '#24292e' : '#0078d4',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {source === 'github' ? (
        <svg viewBox="0 0 16 16" width="100%" height="100%" fill="currentColor">
          <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/>
        </svg>
      ) : (
        <svg viewBox="0 0 32 32" width="100%" height="100%" fill="currentColor">
          <path d="M21.43 28.825c0.074-0.201 0.117-0.432 0.117-0.674 0-0.232-0.040-0.455-0.112-0.663l0.004 0.014-8.209-24.324h7.54c0 0 0.001 0 0.001 0 0.295 0 0.546 0.189 0.637 0.453l0.001 0.005 8.2 24.299c0.022 0.064 0.035 0.139 0.035 0.216 0 0.295-0.189 0.546-0.453 0.637l-0.005 0.001zM15.63 14.515l4.529 13.42c0.023 0.064 0.036 0.139 0.036 0.216 0 0.372-0.301 0.674-0.673 0.675l-0-0.001h-0.037c-0 0-0.001 0-0.001 0-0.151 0-0.291-0.050-0.403-0.134l0.002 0.001-11.605-8.623h6.065zM28.97 30.175c0.001 0 0.001 0 0.002 0 1.118 0 2.024-0.906 2.024-2.024 0-0.233-0.039-0.456-0.111-0.664l0.004 0.014v0.003l-8.204-24.299c-0.278-0.808-1.031-1.378-1.917-1.378h-9.537c-0.886 0.001-1.639 0.571-1.913 1.364l-0.004 0.014-8.203 24.298c-0.068 0.193-0.107 0.416-0.107 0.649 0 1.118 0.906 2.024 2.024 2.024 0.001 0 0.001 0 0.002 0h5.924c0.887-0 1.64-0.57 1.914-1.364l0.004-0.014 1.221-3.614 6.182 4.592c0.333 0.25 0.752 0.4 1.207 0.4v0z" />
        </svg>
      )}
    </div>
  )
}

// --- Stage color palette (shared with StageGanttChart) ---
const STAGE_COLOR_PALETTE = [
  '#5b8fb9', '#8d6e63', '#5da88b', '#9c27b0', '#ef6c00',
  '#c26ba0', '#78909c', '#c7a35d', '#2e7d32', '#bf6e6e',
]

function getStageColor(name: string, allNames: string[]): string {
  const idx = allNames.indexOf(name)
  return STAGE_COLOR_PALETTE[(idx < 0 ? 0 : idx) % STAGE_COLOR_PALETTE.length]
}

function StageGanttChart({ data, loading, error, showSummary = true, metricMode = 'avg' }: {
  data: AvgStageTimelineData | null
  loading: boolean
  error: string | null
  showSummary?: boolean
  metricMode?: MetricMode
}) {
  const [tooltipStage, setTooltipStage] = useState<{ name: string; durationSeconds: number; x: number; y: number } | null>(null)
  const selfRef = useRef<HTMLDivElement>(null)
  const [selfWidth, setSelfWidth] = useState(0)
  useLayoutEffect(() => {
    if (!selfRef.current) return
    const measure = () => { if (selfRef.current) setSelfWidth(selfRef.current.offsetWidth) }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(selfRef.current)
    return () => ro.disconnect()
  }, [])

  const centeredStyle: React.CSSProperties = {
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    height: '100%', color: '#64748b', fontSize: '0.8rem',
  }

  const wrapperStyle: React.CSSProperties = { width: '100%', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }

  if (loading) return <div ref={selfRef} style={wrapperStyle}><div style={centeredStyle}>Loading stage data…</div></div>
  if (error) return <div ref={selfRef} style={wrapperStyle}><div style={{ ...centeredStyle, color: '#ef4444', flexDirection: 'column', gap: '4px', padding: '8px', textAlign: 'center' }}>
    <span>Failed to load stage data</span>
    <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>{error}</span>
  </div></div>
  if (!data || data.stages.length === 0) return <div ref={selfRef} style={wrapperStyle}><div style={centeredStyle}>No stage data available</div></div>

  const displayStages = [...data.stages].sort((a, b) => {
    const aHasStart = a.avgStartOffsetSeconds > 0 || a.avgFinishOffsetSeconds > 0
    const bHasStart = b.avgStartOffsetSeconds > 0 || b.avgFinishOffsetSeconds > 0
    if (aHasStart && bHasStart) return a.avgStartOffsetSeconds - b.avgStartOffsetSeconds
    if (aHasStart) return -1
    if (bHasStart) return 1
    return (a.avgOrderIndex ?? 999) - (b.avgOrderIndex ?? 999)
  })
  const allNames = displayStages.map(s => s.name)

  // Pick the duration field for the selected metric mode
  const getStageDuration = (s: typeof displayStages[0]) => {
    if (metricMode === 'p50') return s.p50DurationSeconds ?? s.avgDurationSeconds
    if (metricMode === 'p75') return s.p75DurationSeconds ?? s.avgDurationSeconds
    if (metricMode === 'p90') return s.p90DurationSeconds ?? s.avgDurationSeconds
    return s.avgDurationSeconds
  }

  const maxStageEnd = displayStages.reduce((max, s) => {
    const start = Number.isFinite(s.avgStartOffsetSeconds) ? s.avgStartOffsetSeconds : 0
    const dur = getStageDuration(s)
    const end = start + (Number.isFinite(dur) ? dur : 0)
    return Math.max(max, end)
  }, 0)
  const total = maxStageEnd > 0 ? maxStageEnd : data.avgTotalWallClockSeconds

  const { stageLayouts, rowCount } = (() => {
    const rowEndTimes: number[] = []
    const layouts = displayStages.map(stage => {
      const startOffset = Number.isFinite(stage.avgStartOffsetSeconds) ? stage.avgStartOffsetSeconds : 0
      const dur = getStageDuration(stage)
      const endOffset = startOffset + (Number.isFinite(dur) ? dur : 0)

      let rowIndex = rowEndTimes.findIndex(end => startOffset >= end)
      if (rowIndex === -1) {
        rowIndex = rowEndTimes.length
        rowEndTimes.push(endOffset)
      } else {
        rowEndTimes[rowIndex] = Math.max(rowEndTimes[rowIndex], endOffset)
      }

      return { stage, startOffset, endOffset, rowIndex }
    })

    return { stageLayouts: layouts, rowCount: Math.max(1, rowEndTimes.length) }
  })()

  const paddingLeft = 8
  const paddingRight = 24
  const paddingTop = 24
  const rowH = 24
  const barH = 16
  const rowGap = 6
  const svgHeight = paddingTop + rowCount * (rowH + rowGap) + 20

  const innerWidth = Math.max(0, selfWidth - paddingLeft - paddingRight)
  const svgWidth = selfWidth

  const tickCount = 5
  const tickStep = total / tickCount


  return (
    <div
      ref={selfRef}
      style={{ width: '100%', flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ padding: '2px 8px 4px', fontSize: '0.65rem', color: '#64748b', flexShrink: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
        <span style={{ width: '3px', height: '12px', background: '#475569', borderRadius: '2px', flexShrink: 0 }} />
        Based on the most recent {data.sampleCount} successful runs to avoid excessive data load.
      </div>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', paddingBottom: showSummary ? '6px' : 0 }}>
        <svg
          width={svgWidth}
          height={svgHeight}
          style={{ overflow: 'visible', flexShrink: 0, maxWidth: '100%' }}
        >
          {/* X-axis ticks */}
          {Array.from({ length: tickCount + 1 }, (_, i) => {
            const t = i * tickStep
            const x = paddingLeft + (total > 0 ? (t / total) * innerWidth : 0)
            return (
              <g key={i}>
                <line x1={x} y1={paddingTop - 4} x2={x} y2={paddingTop + rowCount * (rowH + rowGap) - rowGap}
                  stroke="rgba(71,85,105,0.4)" strokeWidth={1} strokeDasharray="3,3" />
                <text x={x} y={paddingTop - 7} fill="#475569" fontSize="9" textAnchor="middle">
                  {formatSeconds(t)}
                </text>
              </g>
            )
          })}

          {/* Stage bars */}
          {stageLayouts.map(({ stage, startOffset, rowIndex }) => {
            const dur = getStageDuration(stage)
            const barX = paddingLeft + (total > 0 ? (startOffset / total) * innerWidth : 0)
            const barW = Math.max(3, total > 0 ? (dur / total) * innerWidth : 0)
            const barY = paddingTop + rowIndex * (rowH + rowGap) + (rowH - barH) / 2
            const color = getStageColor(stage.name, allNames)
            const failed = stage.result.toLowerCase().includes('fail')

            return (
              <g key={stage.name}>
                <rect
                  x={barX} y={barY} width={barW} height={barH} rx={3}
                  fill={failed ? '#7f1d1d' : color} fillOpacity={0.85}
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={(e) => setTooltipStage({ name: stage.name, durationSeconds: dur, x: e.clientX, y: e.clientY })}
                  onMouseMove={(e) => setTooltipStage(t => t ? { ...t, x: e.clientX, y: e.clientY } : null)}
                  onMouseLeave={() => setTooltipStage(null)}
                />
                {barW > 36 && (
                  <text
                    x={barX + barW / 2} y={barY + barH / 2 + 3.5}
                    fill="rgba(255,255,255,0.85)" fontSize="8.5" textAnchor="middle"
                    style={{ userSelect: 'none', pointerEvents: 'none' }}
                  >
                    {formatSeconds(dur)}
                  </text>
                )}
              </g>
            )
          })}

          {/* Total wall-clock end marker */}
          {total > 0 && (
            <line
              x1={paddingLeft + innerWidth} y1={paddingTop - 4}
              x2={paddingLeft + innerWidth} y2={paddingTop + rowCount * (rowH + rowGap) - rowGap}
              stroke="rgba(100,116,139,0.6)" strokeWidth={1}
            />
          )}
        </svg>

        {showSummary && (
          <>
            {/* Legend */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: '6px 10px',
              padding: '6px 8px 0',
              fontSize: '0.7rem',
              color: '#94a3b8',
              borderTop: '1px solid rgba(51,65,85,0.35)',
              marginTop: '2px',
            }}>
              {displayStages.map(stage => (
                <div key={`legend-${stage.name}`} style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                  <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: getStageColor(stage.name, allNames), flexShrink: 0 }} />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{stage.name}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Tooltip portal */}
      {tooltipStage && createPortal(
        <div style={{
          position: 'fixed',
          left: tooltipStage.x + 12,
          top: tooltipStage.y - 8,
          background: 'rgba(15,23,42,0.97)',
          border: '1px solid rgba(71,85,105,0.7)',
          borderRadius: '8px',
          padding: '7px 10px',
          fontSize: '0.75rem',
          color: '#e2e8f0',
          pointerEvents: 'none',
          zIndex: 9999,
          maxWidth: '220px',
          boxShadow: '0 8px 24px rgba(0,0,0,0.8)',
        }}>
          <div style={{ fontWeight: 600, marginBottom: '4px', color: getStageColor(tooltipStage.name, allNames) }}>
            {tooltipStage.name}
          </div>
          <div style={{ color: '#94a3b8', fontSize: '0.7rem' }}>
            Avg duration: <strong style={{ color: '#e2e8f0' }}>{formatSeconds(tooltipStage.durationSeconds)}</strong>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

function EfficiencyLineChart({ data, metricMode = 'avg' }: { data: ReturnType<typeof processEfficiencyStats>; metricMode?: MetricMode }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })

  useLayoutEffect(() => {
    if (!containerRef.current) return

    const measure = () => {
        if (!containerRef.current) return
        const { offsetWidth, offsetHeight } = containerRef.current
        setSize({ width: offsetWidth, height: offsetHeight })
    }

    measure()

    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  const { width, height } = size
  const hasData = data.length > 0

  return (
    <div ref={containerRef} className="simple-line-chart-container" style={{ width: '100%', height: '100%', position: 'relative' }}>
      {!hasData ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '0.8rem', height: '100%' }}>
            No recent success data
        </div>
      ) : (
        (() => {
          // Chart Calculation Logic
          // We now have 3 metrics: queueAvg, runAvg, totalAvg
          // Check if percentile fields exist, otherwise fallback to avg
          const getMetric = (d: any, type: 'queue' | 'run' | 'total') => {
             if (metricMode === 'avg') return d[`${type}Avg`]
             // Assume convention like queueP50, runP90
             const key = `${type}${metricMode.charAt(0).toUpperCase() + metricMode.slice(1)}`
             return d[key] ?? d[`${type}Avg`] // Fallback to avg if percentile not found
          }

          const queueVals = data.map(d => (getMetric(d, 'queue') || 0) / 60)
          const runVals = data.map(d => (getMetric(d, 'run') || 0) / 60)
          const totalVals = data.map(d => (getMetric(d, 'total') || 0) / 60)

          const paddingLeft = 35
          const paddingRight = 10
          const paddingTop = 30 // Increased for Legend
          const paddingBottom = 20

          const allVals = [...queueVals, ...runVals, ...totalVals]
          const maxValRaw = Math.max(...allVals, 0)
          const maxVal = maxValRaw === 0 ? 5 : maxValRaw * 1.1

          const innerWidth = Math.max(0, width - paddingLeft - paddingRight)
          const innerHeight = Math.max(0, height - paddingTop - paddingBottom)

          // Generate Y-axis ticks
          const tickCount = 4
          const ticks = Array.from({ length: tickCount + 1 }, (_, i) => {
              const val = (maxVal / tickCount) * i
              return { val, y: paddingTop + innerHeight - (val / maxVal) * innerHeight }
          })

          const stepX = data.length > 1 ? innerWidth / (data.length - 1) : 0
          const startX = data.length > 1 ? paddingLeft : width / 2

          const getPoints = (vals: number[]) => vals.map((val, i) => {
              const clamped = Math.max(0, val)
              const x = data.length > 1 ? paddingLeft + i * stepX : startX
              const y = paddingTop + innerHeight - (clamped / maxVal) * innerHeight
              return `${x},${y}`
          }).join(' ')

          const queuePoints = getPoints(queueVals)
          const runPoints = getPoints(runVals)
          const totalPoints = getPoints(totalVals)

          const axisColor = "#475569"
          const axisWidth = 1
          const yAxisX = paddingLeft
          const xAxisY = height - paddingBottom

          // Arrow paths
          const yArrow = `M ${yAxisX} ${paddingTop - 5} L ${yAxisX - 3} ${paddingTop + 1} L ${yAxisX + 3} ${paddingTop + 1} Z`
          const xArrow = `M ${width - 5} ${xAxisY} L ${width - 11} ${xAxisY - 3} L ${width - 11} ${xAxisY + 3} Z`

          // Colors
          const colorQueue = "#f59e0b" // Amber
          const colorRun = "#3b82f6"   // Blue
          const colorTotal = "#22c55e" // Green

          return (
             <svg width="100%" height="100%" style={{ overflow: 'visible', opacity: width > 0 ? 1 : 0, transition: 'opacity 0.2s' }}>
                {/* Legend */}
                <g transform={`translate(${width - 160}, 10)`}>
                    <circle cx="0" cy="0" r="3" fill={colorQueue} />
                    <text x="6" y="3" fill="#cbd5e1" fontSize="9">Queue</text>

                    <circle cx="50" cy="0" r="3" fill={colorRun} />
                    <text x="56" y="3" fill="#cbd5e1" fontSize="9">Run</text>

                    <circle cx="95" cy="0" r="3" fill={colorTotal} />
                    <text x="101" y="3" fill="#cbd5e1" fontSize="9">Total</text>
                </g>

                {/* Grid Lines & Ticks */}
                {ticks.map((t, i) => (
                    <g key={i}>
                        {i > 0 && (
                            <line x1={paddingLeft} y1={t.y} x2={width - paddingRight} y2={t.y} stroke="#334155" strokeWidth="1" strokeDasharray="2 2" opacity="0.5" />
                        )}
                        <text x={paddingLeft - 6} y={t.y} fontSize="10" fill="#94a3b8" textAnchor="end" dy="3">
                            {t.val === 0 ? "0" : (Math.abs(t.val) < 10 ? t.val.toFixed(1) : Math.round(t.val)) + "m"}
                        </text>
                    </g>
                ))}

                {/* Axes */}
                <line x1={yAxisX} y1={xAxisY} x2={yAxisX} y2={paddingTop - 5} stroke={axisColor} strokeWidth={axisWidth} />
                <path d={yArrow} fill={axisColor} />

                <line x1={yAxisX} y1={xAxisY} x2={width - 5} y2={xAxisY} stroke={axisColor} strokeWidth={axisWidth} />
                <path d={xArrow} fill={axisColor} />

                 {data.length > 1 && width > 0 && (
                    <>
                        {/* Lines: draw Run first (wider), then Total on top, so Run peeks through as a border */}
                        <polyline points={runPoints} fill="none" stroke={colorRun} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
                        <polyline points={totalPoints} fill="none" stroke={colorTotal} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                        <polyline points={queuePoints} fill="none" stroke={colorQueue} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    </>
                 )}

                 {/* Points & Tooltips */}
                 {data.map((d, i) => {
                     const x = data.length > 1 ? paddingLeft + i * stepX : startX

                     // Use Total as the Y anchor for the tooltip or circle?
                     // Or draw circles for all 3.
                     // Drawing circles for all 3:
                     const qVal = Math.max(0, (getMetric(d, 'queue') || 0)/60)
                     const rVal = Math.max(0, (getMetric(d, 'run') || 0)/60)
                     const tVal = Math.max(0, (getMetric(d, 'total') || 0)/60)

                     const yQ = paddingTop + innerHeight - (qVal / maxVal) * innerHeight
                     const yR = paddingTop + innerHeight - (rVal / maxVal) * innerHeight
                     const yT = paddingTop + innerHeight - (tVal / maxVal) * innerHeight

                     return (
                         <g key={i} className="chart-point-group">
                             {/* Points */}
                             <circle cx={x} cy={yQ} r="2" fill={colorQueue} />
                             <circle cx={x} cy={yR} r="2" fill={colorRun} />
                             <circle cx={x} cy={yT} r="2" fill={colorTotal} />

                             {/* Hit area - wide rect covering the column */}
                             <rect x={x - (stepX/2 || 10)} y={paddingTop} width={stepX || 20} height={innerHeight} fill="transparent" style={{ pointerEvents: 'auto' }} />

                             {/* Unified Tooltip */}
                             <g className="point-tooltip-container" style={{ pointerEvents: 'none', opacity: 0 }}>
                                 <rect x={x - 45} y={yT - 70} width="90" height="60" fill="rgba(15, 23, 42, 0.95)" rx="4" stroke="#475569" strokeWidth="1"/>
                                 <text x={x} y={yT - 55} textAnchor="middle" fill="#94a3b8" fontSize="10" fontWeight="bold">
                                     {d.date}
                                 </text>
                                 <text x={x} y={yT - 40} textAnchor="middle" fill="#e2e8f0" fontSize="10">
                                     Q: {qVal.toFixed(1)}m
                                 </text>
                                 <text x={x} y={yT - 28} textAnchor="middle" fill="#e2e8f0" fontSize="10">
                                     R: {rVal.toFixed(1)}m
                                 </text>
                                 <text x={x} y={yT - 16} textAnchor="middle" fill="#e2e8f0" fontSize="10">
                                     T: {tVal.toFixed(1)}m
                                 </text>
                             </g>

                             <text x={x} y={xAxisY + 12} textAnchor="middle" fill="#64748b" fontSize="9">
                                 {d.date}
                             </text>
                         </g>
                     )
                 })}
             </svg>
          )
        })()
      )}
    </div>
  )
}

function EfficiencyStageChart({ data }: { data: ReturnType<typeof processEfficiencyStats> }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  useLayoutEffect(() => {
    if (!containerRef.current) return
    const measure = () => {
        if (!containerRef.current) return
        const { offsetWidth, offsetHeight } = containerRef.current
        setSize({ width: offsetWidth, height: offsetHeight })
    }
    measure()
    const resizeObserver = new ResizeObserver(measure)
    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  const { width, height } = size
  // Ensure we render something even if partially empty, but if truly no data, show waiting
  const hasData = data.length > 0; // Check length instead of strict stage existence to show empty days if needed

  // Identify all stages and assign colors
  const allStages = useMemo(() => {
    const stages = new Set<string>()
    data.forEach(d => Object.keys(d.stages).forEach(k => stages.add(k)))
    return Array.from(stages).sort()
  }, [data])

  const colorPalette = useMemo(() => [
      '#5b8fb9', // Blue
      '#8d6e63', // Brown
      '#5da88b', // Green
      '#9c27b0', // Purple
      '#ef6c00', // Deep Orange
      '#c26ba0', // Pink
      '#78909c', // Blue Grey
      '#c7a35d', // Mustard
      '#2e7d32', // Dark Green
      '#bf6e6e'  // Muted Red
  ], [])

  const stageColors = useMemo(() => {
     const map: Record<string, string> = {}
     allStages.forEach((s, i) => {
         map[s] = colorPalette[i % colorPalette.length]
     })
     return map
  }, [allStages, colorPalette])

  if (!hasData) {
      return (
          <div ref={containerRef} style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
             Waiting for stage data...
          </div>
      )
  }

  // Calculate stacking
  // Max height? Sum of stages
  const dailyTotals = data.map(d => {
      return Object.values(d.stages).reduce((a, b) => a + b, 0)
  })
  const maxTotalRaw = Math.max(...dailyTotals, 0)
  const maxTotal = maxTotalRaw === 0 ? 60 : maxTotalRaw * 1.0

  const paddingLeft = 35
  const paddingRight = 10
  const paddingTop = 10 // Reduced since legend is moved out
  const paddingBottom = 20

  const innerWidth = Math.max(0, width - paddingLeft - paddingRight)
  const innerHeight = Math.max(0, height - paddingTop - paddingBottom)

  const stepX = data.length > 0 ? innerWidth / data.length : 0
  const barWidth = Math.max(2, stepX * 0.6)

  // Y Axis Ticks
  const tickCount = 4
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => {
      const val = (maxTotal / tickCount) * i
      return { val, y: paddingTop + innerHeight - (val / maxTotal) * innerHeight }
  })

  // Legend Items
  const legendItems = allStages.map(s => ({ name: s, color: stageColors[s] }))

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column' }}>
        {/* Legend outside SVG */}
        <div style={{
            display: 'flex',
            gap: '8px',
            flexWrap: 'wrap',
            fontSize: '10px',
            color: '#94a3b8',
            padding: '0 0 16px 35px', // Match paddingLeft of chart
            minHeight: '20px'
        }}>
            {legendItems.map(item => (
                <div key={item.name} style={{ display: 'flex', alignItems: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                    <span style={{ width: '8px', height: '8px', backgroundColor: item.color, borderRadius: '2px', display: 'inline-block' }}></span>
                    <span>{item.name}</span>
                </div>
            ))}
        </div>

        <div ref={containerRef} style={{ flex: 1, position: 'relative', minHeight: 0 }}>
            <svg width="100%" height="100%" style={{ overflow: 'visible', opacity: width > 0 ? 1 : 0 }}>
                {/* Grid & Ticks */}
                {ticks.map((t, i) => (
                    <g key={i}>
                        {i > 0 && (
                            <line x1={paddingLeft} y1={t.y} x2={width - paddingRight} y2={t.y} stroke="#334155" strokeWidth="1" strokeDasharray="2 2" opacity="0.5" />
                        )}
                        <text x={paddingLeft - 6} y={t.y} fontSize="10" fill="#94a3b8" textAnchor="end" dy="3">
                            {Math.round(t.val / 60)}m
                        </text>
                    </g>
                ))}

                {/* Bars & Tooltips */}
                {data.map((d, i) => {
                    let currentY = paddingTop + innerHeight // Start at bottom
                    const x = paddingLeft + i * stepX + (stepX - barWidth) / 2

                    // Pre-calculate bar segments
                    const barSegments = allStages.map(stageName => {
                        const val = d.stages[stageName] || 0
                        if (val <= 0) return null
                        const h = (val / maxTotal) * innerHeight
                        const y = currentY - h
                        currentY = y
                        return { stageName, val, h, y, color: stageColors[stageName] }
                    }).filter(Boolean) as { stageName: string, val: number, h: number, y: number, color: string }[]

                    return (
                        <g key={i} className="chart-point-group" onMouseEnter={() => setHoveredIndex(i)} onMouseLeave={() => setHoveredIndex(null)}>
                             {/* The Stacked Bars */}
                            {barSegments.map(seg => (
                                <rect key={seg.stageName} x={x} y={seg.y} width={barWidth} height={seg.h} fill={seg.color} />
                            ))}

                            {/* X Axis Label */}
                             <text x={x + barWidth/2} y={height - 5} textAnchor="middle" fill="#64748b" fontSize="9">
                                {d.date}
                            </text>

                            {/* Hit Area (Full Column) */}
                            <rect x={x - (stepX - barWidth)/2} y={paddingTop} width={stepX} height={innerHeight} fill="transparent" />
                        </g>
                    )
                })}


                {/* Axis Lines */}
                <line x1={paddingLeft} y1={height - paddingBottom} x2={paddingLeft} y2={paddingTop} stroke="#475569" strokeWidth="1" />
                <line x1={paddingLeft} y1={height - paddingBottom} x2={width - 5} y2={height - paddingBottom} stroke="#475569" strokeWidth="1" />
            </svg>
            {/* Tooltip Portal */}
            {hoveredIndex !== null && data[hoveredIndex] && (() => {
                const rect = containerRef.current?.getBoundingClientRect()
                if (!rect) return null

                const i = hoveredIndex
                const d = data[i]

                // Re-calculate layout vars (must match render logic)
                const innerWidth = Math.max(0, width - paddingLeft - paddingRight)
                const innerHeight = Math.max(0, height - paddingTop - paddingBottom)
                const stepX = data.length > 0 ? innerWidth / data.length : 0
                const barWidth = Math.max(2, stepX * 0.6)

                let currentY = paddingTop + innerHeight
                const x = paddingLeft + i * stepX + (stepX - barWidth) / 2

                const barSegments = allStages.map(stageName => {
                    const val = d.stages[stageName] || 0
                    if (val <= 0) return null
                    const h = (val / maxTotal) * innerHeight
                    const y = currentY - h
                    currentY = y
                    return { stageName, val, h, y, color: stageColors[stageName] }
                }).filter(Boolean) as { stageName: string, val: number, h: number, y: number, color: string }[]

                const tooltipWidth = 200
                const tooltipHeight = 24 + barSegments.length * 13
                const halfWidth = tooltipWidth / 2

                // Calculate box Y relative to Chart Top
                const tooltipY = currentY - 10
                let boxY = tooltipY - 20
                // Clamp Y to Chart Area
                const maxBoxY = height - paddingBottom - tooltipHeight
                if (boxY > maxBoxY) boxY = maxBoxY
                if (boxY < paddingTop) boxY = paddingTop

                // Convert to Screen Coords
                let screenLeft = rect.left + x - halfWidth
                const screenTop = rect.top + boxY

                // Screen Edge Clamping
                if (screenLeft < 10) screenLeft = 10
                if (screenLeft + tooltipWidth > window.innerWidth - 10) {
                     screenLeft = window.innerWidth - tooltipWidth - 10
                }

                return createPortal(
                    <div style={{
                        position: 'fixed',
                        left: screenLeft,
                        top: screenTop,
                        width: tooltipWidth,
                        height: tooltipHeight,
                        zIndex: 9999,
                        pointerEvents: 'none',
                        filter: 'drop-shadow(0 4px 6px rgba(0,0,0,0.3))'
                    }}>
                        <svg width="100%" height="100%" style={{ overflow: 'visible' }}>
                            <rect
                                x={0}
                                y={0}
                                width={tooltipWidth}
                                height={tooltipHeight}
                                fill="rgba(15, 23, 42, 0.95)"
                                rx="4"
                                stroke="#475569"
                                strokeWidth="1"
                            />
                            <text
                                x={tooltipWidth / 2}
                                y={14}
                                textAnchor="middle"
                                fill="#e2e8f0"
                                fontSize="10"
                                fontWeight="bold"
                            >
                                {d.date}
                            </text>
                            {barSegments.map((seg, idx) => {
                                const rowY = 28 + (idx * 13)
                                return (
                                    <g key={seg.stageName}>
                                        <circle cx={10} cy={rowY - 3} r="2.5" fill={seg.color} />
                                        <text x={18} y={rowY} fill="#cbd5e1" fontSize="9" textAnchor="start">
                                            {seg.stageName}: {(seg.val/60).toFixed(1)}m
                                        </text>
                                    </g>
                                )
                            })}
                        </svg>
                    </div>,
                    document.body
                )
            })()}
        </div>
    </div>
  )
}

function EfficiencyCard({ dashboard, stats, loading, error, windowMode, windowValue, onRefresh, onDelete, onRename }: DashboardCardProps) {
  const isCiPipeline = dashboard.name.includes('CI')
  const [metricMode, setMetricMode] = useState<MetricMode>('avg')
  const dailyStats = useMemo(() => processEfficiencyStats(stats?.rawRuns || [], windowMode, windowValue), [stats?.rawRuns, windowMode, windowValue])
  const wVal = windowValue || 7

  const [showTimeline, setShowTimeline] = useState(false)
  const [timelineData, setTimelineData] = useState<AvgStageTimelineData | null>(null)
  const [timelineLoading, setTimelineLoading] = useState(false)
  const [timelineError, setTimelineError] = useState<string | null>(null)
  const timelineCacheRef = useRef<Map<string, AvgStageTimelineData>>(new Map())

  // Prefetch averaged timeline whenever stats are ready
  useEffect(() => {
    if (!stats?.rawRuns?.length) return

    const runIds = (stats.rawRuns || [])
      .filter(r => {
        const res = (r.result || '').toLowerCase()
        if (res !== 'succeeded' && res !== 'partiallysucceeded' && res !== 'success') return false
        return r.id != null
      })
      .sort((a, b) => new Date(b.startTime || b.queueTime || 0).getTime() - new Date(a.startTime || a.queueTime || 0).getTime())
      .slice(0, 20)
      .map(r => String(r.id))

    if (runIds.length === 0) return

    const cacheKey = runIds.slice().sort().join(',')
    if (timelineCacheRef.current.has(cacheKey)) {
      setTimelineData(timelineCacheRef.current.get(cacheKey)!)
      return
    }
    if (timelineLoading) return
    setTimelineLoading(true)
    setTimelineError(null)

    let url: string
    if (dashboard.source === 'github') {
      const params = new URLSearchParams({
        orgUrl: dashboard.orgUrl || '',
        repo: dashboard.project || '',
        runIds: runIds.join(','),
      })
      url = `/api/github/timeline-avg?${params}`
    } else {
      const params = new URLSearchParams({
        orgUrl: dashboard.orgUrl || '',
        project: dashboard.project || '',
        buildIds: runIds.join(','),
      })
      url = `/api/pipelines/timeline-avg?${params}`
    }

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), 30000)
    fetch(url, { signal: controller.signal })
      .then(r => r.ok ? r.json() : r.text().then(t => { throw new Error(t) }))
      .then((data: AvgStageTimelineData) => {
        timelineCacheRef.current.set(cacheKey, data)
        setTimelineData(data)
      })
      .catch(e => setTimelineError(e.name === 'AbortError' ? 'Timeline request timed out' : e.message))
      .finally(() => {
        window.clearTimeout(timeoutId)
        setTimelineLoading(false)
      })
  }, [stats?.rawRuns]) // eslint-disable-line react-hooks/exhaustive-deps

  // Calculate the primary value (Current Period) by filtering rawRuns to the current window
  // IMPORTANT: We cannot use stats.averages directly because for efficiency cards,
  // stats.rawRuns contains the full 14-day history (needed for trend calculation),
  // so stats.averages is calculated from ALL runs, not just the current window.
  // This was causing a serious bug where efficiency cards showed different durations than standard cards.
  const currentVal = useMemo(() => {
    if (!stats) return 0

    const runs = stats.rawRuns || []
    if (runs.length === 0) return 0

    const now = new Date()
    const msPerDay = 24 * 60 * 60 * 1000
    const cutoffStart = new Date(now.getTime() - (wVal * msPerDay))

    const durations: number[] = []

    runs.forEach(r => {
        const res = (r.result || '').toLowerCase()
        if (res !== 'succeeded' && res !== 'partiallysucceeded' && res !== 'success') return

        const dStr = r.startTime || r.queueTime
        if (!dStr) return
        const d = new Date(dStr)

        // Filter to current window only
        if (d < cutoffStart) return

        const qT = r.queueTime ? new Date(r.queueTime) : null
        const sT = r.startTime ? new Date(r.startTime) : null
        const fT = r.finishTime ? new Date(r.finishTime) : null

        let dur = 0
        // ADO retry-attempt filter: queueTime is original, startTime updates to latest attempt.
        // If gap > 4h, it's inter-attempt wait, not real queue — use finish-start instead.

        if (qT && fT && sT) {
            const rawQueueDur = (sT.getTime() - qT.getTime()) / 1000
            const isRetryGap = rawQueueDur > 4 * 60 * 60

            if (isRetryGap) {
                dur = (fT.getTime() - sT.getTime()) / 1000
            } else {
                dur = (fT.getTime() - qT.getTime()) / 1000
            }
        } else if (sT && fT) {
            // Fallback if no queue time
            dur = (fT.getTime() - sT.getTime()) / 1000
        }

        if (dur > 0) {
            durations.push(dur)
        }
    })

    if (durations.length === 0) return 0

    if (metricMode === 'avg') {
        return durations.reduce((a, b) => a + b, 0) / durations.length
    } else {
        durations.sort((a, b) => a - b)
        const p = parseInt(metricMode.replace('p', ''), 10)
        const idx = Math.ceil((p / 100) * durations.length) - 1
        return durations[Math.max(0, idx)]
    }
  }, [stats, metricMode, wVal])

  const trendInfo = useMemo(() => {
      const runs = stats?.rawRuns || []
      // If no runs or specifically 'Runs' mode (which returns no history), we can't calculate trend
      if (!runs.length || windowMode === 'runs') {
          return { currentVal, prevVal: 0, direction: 'flat', pct: 0 }
      }

      const now = new Date()

      // Calculates metric for any time window using client-side aggregation
      // Used for both current period and previous period to ensure consistency
      const getHistoricalMetric = (startDaysAgo: number, endDaysAgo: number) => {
         const msPerDay = 24 * 60 * 60 * 1000
         const cutoffStart = new Date(now.getTime() - (startDaysAgo * msPerDay))
         const cutoffEnd = new Date(now.getTime() - (endDaysAgo * msPerDay))

         const durations: number[] = []

         runs.forEach(r => {
             const res = (r.result || '').toLowerCase()
             if (res !== 'succeeded' && res !== 'partiallysucceeded' && res !== 'success') return

             const dStr = r.startTime || r.queueTime
             if (!dStr) return
             const d = new Date(dStr)

             if (d >= cutoffStart && d < cutoffEnd) {
                 const qT = r.queueTime ? new Date(r.queueTime) : null
                 const sT = r.startTime ? new Date(r.startTime) : null
                 const fT = r.finishTime ? new Date(r.finishTime) : null

                 let dur = 0
                 // ADO retry-attempt filter: queueTime is original, startTime updates to latest attempt.
                 // If gap > 4h, it's inter-attempt wait, not real queue — use finish-start instead.

                 if (qT && fT && sT) {
                     const rawQueueDur = (sT.getTime() - qT.getTime()) / 1000
                     const isRetryGap = rawQueueDur > 4 * 60 * 60

                     if (isRetryGap) {
                         dur = (fT.getTime() - sT.getTime()) / 1000
                     } else {
                         dur = (fT.getTime() - qT.getTime()) / 1000
                     }
                 } else if (sT && fT) {
                     // Fallback if no queue time
                     dur = (fT.getTime() - sT.getTime()) / 1000
                 }

                 if (dur > 0) {
                     durations.push(dur)
                 }
             }
         })

         if (durations.length === 0) return 0

         if (metricMode === 'avg') {
             return durations.reduce((a, b) => a + b, 0) / durations.length
         } else {
             durations.sort((a, b) => a - b)
             const p = parseInt(metricMode.replace('p', ''), 10)
             // Simple percentile calculation to match approximate server behavior for trend
             const idx = Math.ceil((p / 100) * durations.length) - 1
             return durations[Math.max(0, idx)]
         }
      }

      // Calculate previous value (e.g. previous 7 days)
      const prevVal = getHistoricalMetric(wVal * 2, wVal)

      let direction = 'flat'
      let pct = 0

      if (prevVal > 0) {
          const diff = currentVal - prevVal
          pct = (diff / prevVal) * 100
          if (diff > 0.1) direction = 'up'   // Increased duration
          if (diff < -0.1) direction = 'down' // Decreased duration
      }

      return { currentVal, prevVal, direction, pct: Math.abs(pct) }
  }, [stats?.rawRuns, wVal, metricMode, windowMode, currentVal])

  const cardClassName = isCiPipeline ? 'dashboard-card dashboard-card-ci' : 'dashboard-card'
  const cardStyle = {
    position: 'relative' as const,
    overflow: 'hidden',
    background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.06) 0%, rgba(245, 158, 11, 0.03) 100%), #0f172a',
    height: '100%',
  }

  return (
    <div className="flip-card-scene">
      <div className="flip-card-inner">

        {/* FRONT FACE */}
        <div className="flip-card-face">
          <article className={cardClassName} style={cardStyle}>
            <CardBackgroundIcon source={dashboard.source || (dashboard.orgUrl?.includes('github.com') ? 'github' : 'ado')} />
            <div className="dashboard-card-header" style={{ position: 'relative', zIndex: 1 }}>
                <EditableTitle
                    title={dashboard.name}
                    url={stats?.pipelineUrl}
                    isCiPipeline={isCiPipeline}
                    source={dashboard.source || (dashboard.orgUrl?.includes('github.com') ? 'github' : 'ado')}
                    onRename={onRename}
                />
                <div className="dashboard-card-header-actions">
                  <button type="button" className={`icon-btn icon-btn-refresh${loading ? ' is-spinning' : ''}`} onClick={onRefresh} aria-label="Refresh" title="Refresh">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                  </button>
                  {error && <span className="chip chip-ghost">Error: {error}</span>}
                  <button type="button" className="icon-btn icon-btn-delete" onClick={onDelete} aria-label="Delete">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                  </button>
                </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center' }}>
              <div className="metric-section-title" style={{ marginTop: '0', marginBottom: '0.5rem', display: 'flex', alignItems: 'center' }}>
                  <span className="metric-section-dot metric-section-dot-completed" style={{ backgroundColor: '#22c55e', boxShadow: '0 0 6px rgba(34, 197, 94, 0.5)' }} />
                  <span style={{ marginRight: '8px' }}>Total Duration</span>
                   <select
                     className="select-input"
                     style={{ fontSize: '0.8rem', padding: '1px 4px', height: '22px', borderColor: '#334155', background: 'transparent', color: '#94a3b8', cursor: 'pointer' }}
                     value={metricMode}
                     onChange={(e) => setMetricMode(e.target.value as MetricMode)}
                   >
                       <option value="avg">Avg</option>
                       <option value="p50">P50</option>
                       <option value="p75">P75</option>
                       <option value="p90">P90</option>
                   </select>
              </div>
              <div style={{ padding: '0 0.5rem 0' }}>
                   <div className="metric-value" style={{
                     fontSize: '1.5rem',
                     marginBottom: '1rem',
                     display: 'flex',
                     alignItems: 'center'
                   }}>
                       {formatSeconds(trendInfo?.currentVal ?? null)}

                       {trendInfo && trendInfo.direction !== 'flat' && trendInfo.prevVal > 0 && (
                           <div style={{
                               marginLeft: '12px',
                               fontSize: '0.9rem',
                               color: trendInfo.direction === 'down' ? '#22c55e' : '#ef4444',
                               display: 'flex', alignItems: 'center', backgroundColor: trendInfo.direction === 'down' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                               padding: '2px 6px', borderRadius: '4px'
                            }}>
                               <span style={{ marginRight: '4px' }}>{trendInfo.direction === 'down' ? '↓' : '↑'}</span>
                               {trendInfo.pct.toFixed(1) + '%'}
                           </div>
                       )}
                       <button
                         type="button"
                         className="btn-secondary"
                         onClick={() => setShowTimeline((prev) => !prev)}
                         style={{ marginLeft: 'auto', padding: '3px 6px', height: '24px', borderRadius: '3px', display: 'flex', alignItems: 'center' }}
                       >
                         {showTimeline ? (
                           <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
                         ) : (
                           <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="3" height="16" rx="1"/><rect x="9" y="8" width="3" height="12" rx="1"/><rect x="15" y="11" width="3" height="9" rx="1"/></svg>
                         )}
                       </button>
                   </div>
                   <div style={{ height: '270px', width: '100%', paddingBottom: '0', display: 'flex', flexDirection: 'column', position: 'relative' }}>
                       <div key={showTimeline ? 'timeline' : 'trend'} style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', animation: 'effCardFadeIn 0.25s ease' }}>
                         {showTimeline ? (
                           <StageGanttChart
                             data={timelineData}
                             loading={timelineLoading}
                             error={timelineError}
                             metricMode={metricMode}
                           />
                         ) : (
                           <EfficiencyLineChart data={dailyStats} metricMode={metricMode} />
                         )}
                       </div>
                   </div>
              </div>
            </div>
          </article>
        </div>

        {/* BACK FACE */}
        <div className="flip-card-face flip-card-back" />

      </div>
    </div>
  )
}

function EfficiencyStageCard({ dashboard, stats, loading, error, windowMode, windowValue, onRefresh, onDelete, onRename }: DashboardCardProps) {
  const isCiPipeline = dashboard.name.includes('CI')
  const dailyStats = useMemo(() => processEfficiencyStats(stats?.rawRuns || [], windowMode, windowValue), [stats?.rawRuns, windowMode, windowValue])
  const hasStages = useMemo(() => dailyStats.some(d => Object.keys(d.stages).length > 0), [dailyStats])

  return (
    <article className={isCiPipeline ? 'dashboard-card dashboard-card-ci' : 'dashboard-card'} style={{
      gap: '0.1rem',
      position: 'relative',
      overflow: 'hidden',
      background: 'linear-gradient(135deg, rgba(251, 191, 36, 0.06) 0%, rgba(245, 158, 11, 0.03) 100%), #0f172a'
    }}>
        <CardBackgroundIcon source={dashboard.source} />
        <div className="dashboard-card-header" style={{ position: 'relative', zIndex: 1 }}>
            <EditableTitle
                title={dashboard.name}
                url={stats?.pipelineUrl}
                isCiPipeline={isCiPipeline}
                source={dashboard.source}
                onRename={onRename}
            />
            <div className="dashboard-card-header-actions">
              <button type="button" className={`icon-btn icon-btn-refresh${loading ? ' is-spinning' : ''}`} onClick={onRefresh} aria-label="Refresh" title="Refresh">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
              </button>
              {error && <span className="chip chip-ghost">Error: {error}</span>}
              <button type="button" className="icon-btn icon-btn-delete" onClick={onDelete} aria-label="Delete">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
              </button>
            </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'center', padding: '0 0.5rem 0' }}>
             {hasStages ? (
                 <>
                    <div style={{
                      height: '290px',
                      width: '100%',
                      paddingBottom: '0'
                    }}>
                        <EfficiencyStageChart data={dailyStats} />
                    </div>
                 </>
             ) : (
                <div style={{ height: '290px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94a3b8', fontSize: '0.8rem' }}>
                    {loading ? 'Loading detailed stage data...' : 'No stage data available'}
                </div>
             )}
        </div>
    </article>
  )
}

function processDailyStats(runs: PipelineRun[], windowMode?: RecentWindowMode, windowValue?: number) {
  const statsMap = new Map<string, { total: number; success: number }>()

  // Calculate cutoff if in days mode
  let cutoffTime = 0
  if (windowMode === 'days' && windowValue && windowValue > 0) {
    const now = new Date()
    // Reset to start of the day windowValue days ago?
    // Or just use exact time? Usually days view implies whole days.
    // Let's match the server logic generally or just use date comparison.
    const d = new Date()
    d.setDate(now.getDate() - (windowValue - 1))
    d.setHours(0, 0, 0, 0)
    cutoffTime = d.getTime()
  }

  const sortedRuns = [...runs].sort((a, b) => {
    const dateA = new Date(a.startTime || a.queueTime || '')
    const dateB = new Date(b.startTime || b.queueTime || '')
    return dateA.getTime() - dateB.getTime()
  })

  sortedRuns.forEach((run) => {
    const dateStr = run.startTime || run.queueTime
    if (!dateStr) return
    const date = new Date(dateStr)

    // Filter out runs older than window
    if (cutoffTime > 0 && date.getTime() < cutoffTime) {
      return
    }

    // MM/DD format
    // MM/DD format
    const key = `${date.getMonth() + 1}/${date.getDate()}`

    const result = (run.result || '').toLowerCase()

    // We count 'succeeded' or 'partiallysucceeded' as success
    // We count 'failed' as failure
    // We ignore others for success rate calculation
    // Update: Added support for GitHub 'success', 'failure', 'timed_out'
    const isSuccess = result === 'succeeded' || result === 'partiallysucceeded' || result === 'success'
    const isFailed = result === 'failed' || result === 'failure' || result === 'timed_out'

    if (isSuccess || isFailed) {
      const entry = statsMap.get(key) || { total: 0, success: 0 }
      entry.total += 1
      if (isSuccess) entry.success += 1
      statsMap.set(key, entry)
    }
  })

  return Array.from(statsMap.entries()).map(([date, { total, success }]) => ({
    date,
    rate: Math.round((success / total) * 100),
  }))
}

function SimpleLineChart({ data, isCiPipeline }: { data: { date: string; rate: number }[]; isCiPipeline: boolean }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(0)
  const [width, setWidth] = useState(0)
  const gradientId = useId()

  useEffect(() => {
    if (!containerRef.current) return

    // Initial measure
    const rect = containerRef.current.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) {
      setWidth(rect.width)
      setHeight(rect.height)
    }

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect
        // Only update if dimensions verifyably changed to avoid loops
        if (width > 0 && height > 0) {
           setWidth((prev) => Math.abs(prev - width) > 1 ? width : prev)
           setHeight((prev) => Math.abs(prev - height) > 1 ? height : prev)
        }
      }
    })
    resizeObserver.observe(containerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  // Always render the container so the ref is always attached and the effect works
  return (
    <div ref={containerRef} className="simple-line-chart-container" style={{ width: '100%', height: '100%', minHeight: '0', position: 'relative' }}>
        {data.length === 0 ? (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', color: '#94a3b8', fontSize: '0.8rem' }}>
            No recent data
          </div>
        ) : (width === 0 || height === 0) ? (
            /* Wait for resize observer to trigger */
             null
        ) : (
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ overflow: 'visible', display: 'block' }}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="100%" stopColor="#3b82f6" />
              </linearGradient>
            </defs>


            {(() => {
               // Recalculate layout vars inside render since they depend on width/height
               const paddingLeft = 40
               const paddingRight = 35
               const paddingTop = 15
               const paddingBottom = 20
               const innerHeight = Math.max(0, height - paddingTop - paddingBottom)
               const maxY = 100
               const targetRate = isCiPipeline ? 95 : 80
               const targetY = paddingTop + innerHeight - (targetRate / maxY) * innerHeight

               const axisColor = "#475569"
               const axisWidth = 1
               const yAxisX = paddingLeft
               const yAxisBottom = height - paddingBottom
               const yAxisTop = paddingTop - 12
               const xAxisY = height - paddingBottom
               const xAxisLeft = paddingLeft
               const xAxisRight = width - paddingRight + 5

               const maxX = Math.max(1, data.length - 1)
               const startOffset = 10
               const inputInnerWidth = Math.max(0, width - paddingLeft - paddingRight) // local var to avoid shadow
               const effectiveWidth = Math.max(0, inputInnerWidth - startOffset)

               const points = data.map((d, i) => {
                  const x = paddingLeft + startOffset + (i / maxX) * effectiveWidth
                  const y = paddingTop + innerHeight - (d.rate / maxY) * innerHeight
                  return `${x},${y}`
               }).join(' ')

               return (
                 <>
                   {/* Grid lines */}
                   {[0, 25, 50, 75, 100].map(tick => {
                      const y = paddingTop + innerHeight - (tick / maxY) * innerHeight
                      return (
                        <g key={tick}>
                          <line x1={paddingLeft} y1={y} x2={width - paddingRight} y2={y} stroke="#334155" strokeWidth="1" strokeDasharray="2 2" />
                          <text x={paddingLeft - 6} y={y} fontSize="10" fill="#94a3b8" textAnchor="end" dy="3">{tick}%</text>
                        </g>
                      )
                    })}

                   {/* Reference Line */}
                   <line
                     x1={paddingLeft} y1={targetY}
                     x2={width - paddingRight} y2={targetY}
                     stroke="#22c55e" strokeWidth="1" strokeDasharray="4 2"
                     style={{ opacity: 0.6 }}
                   />

                   {/* Axes */}
                   <line x1={yAxisX} y1={yAxisBottom} x2={yAxisX} y2={yAxisTop} stroke={axisColor} strokeWidth={axisWidth} />
                   <path d={`M ${yAxisX} ${yAxisTop} L ${yAxisX - 3} ${yAxisTop + 6} L ${yAxisX + 3} ${yAxisTop + 6} Z`} fill={axisColor} />
                   <line x1={xAxisLeft} y1={xAxisY} x2={xAxisRight} y2={xAxisY} stroke={axisColor} strokeWidth={axisWidth} />
                   <path d={`M ${xAxisRight} ${xAxisY} L ${xAxisRight - 6} ${xAxisY - 3} L ${xAxisRight - 6} ${xAxisY + 3} Z`} fill={axisColor} />

                   {/* X-axis labels */}
                   {data.map((d, i) => {
                     const x = paddingLeft + startOffset + (i / maxX) * effectiveWidth
                     return <text key={i} x={x} y={height - 5} fontSize="10" fill="#94a3b8" textAnchor="middle">{d.date}</text>
                   })}

                   {/* Polyline */}
                   <polyline points={points} fill="none" stroke={`url(#${gradientId})`} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />

                   {/* Dots */}
                   {data.map((d, i) => {
                     const x = paddingLeft + startOffset + (i / maxX) * effectiveWidth
                     const y = paddingTop + innerHeight - (d.rate / maxY) * innerHeight
                     return (
                       <g key={i} className="chart-dot-group">
                         <circle cx={x} cy={y} r="6" fill="white" fillOpacity="0" style={{ cursor: 'pointer' }}><title>{`${d.date}: ${d.rate}%`}</title></circle>
                         <circle cx={x} cy={y} r="2" fill={`url(#${gradientId})`} stroke="#0f172a" strokeWidth="1" style={{ pointerEvents: 'none' }} />
                       </g>
                     )
                   })}
                 </>
               )
            })()}
          </svg>
        )}
    </div>
  )
}


function DashboardCard({ dashboard, stats, loading, error, onRefresh, onConfigureAlert, onDelete, onRename, windowMode, windowValue }: DashboardCardProps) {
  const status = stats?.latestRunStatus ?? null
  const totals = stats?.totals
  const averages = stats?.averages
  const isCiPipeline = dashboard.name.includes('CI')

  const [metricMode, setMetricMode] = useState<MetricMode>('avg')


  const { completedQueueWait, completedDuration, completedTotalDuration } = useMemo(() => {
    if (metricMode === 'avg') {
      return {
        completedQueueWait: averages?.completedQueueWaitSeconds ?? null,
        completedDuration: averages?.completedDurationSeconds ?? null,
        completedTotalDuration: averages?.completedTotalDurationSeconds ??
          (averages?.completedQueueWaitSeconds != null && averages?.completedDurationSeconds != null
            ? averages.completedQueueWaitSeconds + averages.completedDurationSeconds
            : null),
      }
    }
    const p = stats?.percentiles
    if (!p) return { completedQueueWait: null, completedDuration: null, completedTotalDuration: null }
    // Ensure key is typed correctly if needed, simpler to cast
    const key = metricMode as keyof typeof p.completedQueueWaitSeconds

    return {
      completedQueueWait: p.completedQueueWaitSeconds[key] ?? null,
      completedDuration: p.completedDurationSeconds[key] ?? null,
      completedTotalDuration: p.completedTotalDurationSeconds[key] ?? null,
    }
  }, [metricMode, averages, stats?.percentiles])

  const [showHistory, setShowHistory] = useState(false)
  const dailyStats = useMemo(() => processDailyStats(stats?.rawRuns || [], windowMode, windowValue), [stats?.rawRuns, windowMode, windowValue])


  const sparkBars = useMemo(() => {
    if (!totals) return []
    const { completed, failed, queued, running } = totals
    const items: { cls: string; h: number }[] = []
    const total = completed + failed + queued + running || 1
    if (completed) items.push({ cls: 'spark-bar-green', h: (completed / total) * 18 + 4 })
    if (failed) items.push({ cls: 'spark-bar-red', h: (failed / total) * 18 + 4 })
    if (queued) items.push({ cls: 'spark-bar-yellow', h: (queued / total) * 18 + 4 })
    if (running) items.push({ cls: 'spark-bar-blue', h: (running / total) * 18 + 4 })
    return items
  }, [totals])

  const { donutSegments, successRate } = useMemo(() => {
    const completed = totals?.completed ?? 0
    const failed = totals?.failed ?? 0
    const queued = totals?.queued ?? 0
    const running = totals?.running ?? 0
    const canceled = totals?.canceled ?? 0
    const other = totals?.other ?? 0

    const total = completed + failed + queued + running + canceled + other
    const safeTotal = total || 1

    const circleRadius = 16
    const circumference = 2 * Math.PI * circleRadius

    let offset = 0
    const makeSegment = (key: string, value: number, cls: string) => {
      const length = (value / safeTotal) * circumference
      const segment = {
        key,
        className: cls,
        dashArray: `${length} ${circumference}`,
        dashOffset: -offset,
      }
      offset += length
      return segment
    }

    const segments = [
      makeSegment('completed', completed, 'donut-arc-completed'),
      makeSegment('failed', failed, 'donut-arc-failed'),
      makeSegment('queued', queued, 'donut-arc-queued'),
      makeSegment('running', running, 'donut-arc-running'),
      makeSegment('canceled', canceled, 'donut-arc-canceled'),
      makeSegment('other', other, 'donut-arc-other'),
    ]

    const finished = completed + failed
    const successPct = finished > 0 ? ((completed / finished) * 100).toFixed(1) : null
    const failurePct = finished > 0 ? (100 - parseFloat(successPct || '0')).toFixed(1) : null

    return {
      donutSegments: segments,
      successRate: successPct,
      failureRate: failurePct,
      totalRuns: total,
    }
  }, [totals])

  const statusClass = statusColorClass(status)



  return (
    <article className={isCiPipeline ? 'dashboard-card dashboard-card-ci' : 'dashboard-card'} style={{ position: 'relative', overflow: 'hidden' }}>
      <CardBackgroundIcon source={dashboard.source || (dashboard.orgUrl?.includes('github.com') ? 'github' : 'ado')} />
      <div className="dashboard-card-header" style={{ position: 'relative', zIndex: 1 }}>
        <EditableTitle
            title={dashboard.name}
            url={stats?.pipelineUrl}
            isCiPipeline={isCiPipeline}
            source={dashboard.source || (dashboard.orgUrl?.includes('github.com') ? 'github' : 'ado')}
            onRename={onRename}
        />
        <div className="dashboard-card-header-actions">
          <button type="button" className={`icon-btn icon-btn-refresh${loading ? ' is-spinning' : ''}`} onClick={onRefresh} aria-label="Refresh" title="Refresh">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
          </button>
          <button type="button" className="icon-btn icon-btn-alert" onClick={onConfigureAlert} aria-label="Configure Alert" title="Alert">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
          </button>
          {error && <span className="chip chip-ghost">Error: {error}</span>}
          <button type="button" className="icon-btn icon-btn-delete" onClick={onDelete} aria-label="Delete dashboard">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
          </button>
        </div>
      </div>

      <div className="metric-section-title">
        <span className="metric-section-dot metric-section-dot-completed" />
        <span>Completed</span>
        <select
          className="metric-mode-select"
          value={metricMode}
          onChange={(e) => setMetricMode(e.target.value as MetricMode)}
          onClick={(e) => e.stopPropagation()}
          style={{
            fontSize: '11px',
            padding: '2px 4px',
            borderRadius: '4px',
            border: '1px solid #334155',
            background: '#1e293b',
            color: '#94a3b8',
            cursor: 'pointer',
            marginLeft: '-4px'
          }}
        >
          <option value="avg">Avg</option>
          <option value="p50">P50</option>
          <option value="p75">P75</option>
          <option value="p90">P90</option>
        </select>
      </div>
      <div className="metric-row">
        <div className="metric-card metric-card-running">
          <div className="metric-caption">Queue Duration</div>
          <div className="metric-value">
            {formatSeconds(completedQueueWait)}
          </div>
        </div>
        <div className="metric-card metric-card-running">
          <div className="metric-caption">Run Duration</div>
          <div className="metric-value">
            {formatSeconds(completedDuration)}
          </div>
        </div>
        <div className="metric-card metric-card-completed">
          <div className="metric-caption">Total Duration</div>
          <div className="metric-value">
            {formatSeconds(completedTotalDuration)}
          </div>
        </div>
      </div>

      <div className="status-overview" style={{
        position: 'relative',
        overflow: 'hidden'
      }}>

        <button
          type="button"
          onClick={() => setShowHistory((prev) => !prev)}
          style={{
            position: 'absolute',
            top: '4px',
            right: '4px',
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '4px',
            color: '#94a3b8',
            cursor: 'pointer',
            padding: '4px 6px',
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
          title={showHistory ? 'Show Summary' : 'Show History'}
        >
          {showHistory ? (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10"></circle>
              <polyline points="12 6 12 12 16 14"></polyline>
            </svg>
          ) : (
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"></polyline>
            </svg>
          )}
        </button>

        {/* Chart View */}
        <div className={`status-view-layer layer-chart ${showHistory ? 'status-view-visible' : 'status-view-hidden'}`}>
             <SimpleLineChart data={dailyStats} isCiPipeline={isCiPipeline} />
        </div>

        {/* Donut View */}
        <div className={`status-view-layer layer-donut ${!showHistory ? 'status-view-visible' : 'status-view-hidden'}`}>
            <div className="status-donut" aria-hidden="true">
              <svg viewBox="0 0 40 40" className="status-donut-svg">
                <defs>
                  <linearGradient id="donut-gradient-completed" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="rgba(74, 222, 128, 0.6)" />
                    <stop offset="100%" stopColor="rgba(34, 197, 94, 1)" />
                  </linearGradient>
                  <linearGradient id="donut-gradient-failed" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="rgba(252, 165, 165, 0.6)" />
                    <stop offset="100%" stopColor="rgba(248, 113, 113, 1)" />
                  </linearGradient>
                  <linearGradient id="donut-gradient-queued" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="rgba(253, 224, 71, 0.6)" />
                    <stop offset="100%" stopColor="rgba(250, 204, 21, 1)" />
                  </linearGradient>
                  <linearGradient id="donut-gradient-running" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="rgba(147, 197, 253, 0.6)" />
                    <stop offset="100%" stopColor="rgba(59, 130, 246, 1)" />
                  </linearGradient>
                  <linearGradient id="donut-gradient-canceled" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="rgba(209, 213, 219, 0.6)" />
                    <stop offset="100%" stopColor="rgba(148, 163, 184, 1)" />
                  </linearGradient>
                  <linearGradient id="donut-gradient-other" x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="rgba(148, 163, 184, 0.6)" />
                    <stop offset="100%" stopColor="rgba(100, 116, 139, 1)" />
                  </linearGradient>
                </defs>
                <circle
                  className="donut-arc-bg"
                  cx="20"
                  cy="20"
                  r="16"
                  strokeWidth="6"
                  fill="transparent"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.key}
                    className={seg.className}
                    cx="20"
                    cy="20"
                    r="16"
                    strokeWidth="6"
                    fill="transparent"
                    strokeDasharray={seg.dashArray}
                    strokeDashoffset={seg.dashOffset}
                  />
                ))}
              </svg>
              <div className="status-donut-center">
                <div className="status-donut-main">{successRate != null ? `${successRate}%` : '—'}</div>
                <div className="status-donut-label">Success</div>
              </div>
            </div>
            <div className="status-overview-legend">
              <div className="status-overview-row">
                <div className="status-overview-label">
                  <span className="status-overview-dot status-overview-dot-success" />
                  <span>Completed</span>
                </div>
                <div className="status-overview-value">{totals?.completed ?? 0}</div>
              </div>
              <div className="status-overview-row">
                <div className="status-overview-label">
                  <span className="status-overview-dot status-overview-dot-failed" />
                  <span>Failed</span>
                </div>
                <div className="status-overview-value">{totals?.failed ?? 0}</div>
              </div>
              <div className="status-overview-row">
                <div className="status-overview-label">
                  <span className="status-overview-dot status-overview-dot-queued" />
                  <span>Queued</span>
                </div>
                <div className="status-overview-value">{totals?.queued ?? 0}</div>
              </div>
              <div className="status-overview-row">
                <div className="status-overview-label">
                  <span className="status-overview-dot status-overview-dot-running" />
                  <span>Running</span>
                </div>
                <div className="status-overview-value">{totals?.running ?? 0}</div>
              </div>
              <div className="status-overview-row">
                <div className="status-overview-label">
                  <span className="status-overview-dot status-overview-dot-canceled" />
                  <span>Canceled</span>
                </div>
                <div className="status-overview-value">{totals?.canceled ?? 0}</div>
              </div>
              {(totals?.other ?? 0) > 0 && (
                <div className="status-overview-row">
                  <div className="status-overview-label">
                    <span className="status-overview-dot status-overview-dot-other" />
                    <span>Other</span>
                  </div>
                  <div className="status-overview-value">{totals?.other ?? 0}</div>
                </div>
              )}
            </div>
        </div>
      </div>

      <div className="card-footer">
        <div className="card-footer-left">
          {stats?.latestRunId && stats.latestRunUrl ? (
            <a href={stats.latestRunUrl} className="badge-latest-id" target="_blank" rel="noreferrer">
              {status && <span className={`pill-status-dot ${statusClass}`} />}
              <span>{stats.latestRunLabel ?? `#${stats.latestRunId}`}</span>
            </a>
          ) : (
            'n/a'
          )}
        </div>
        <div className="card-footer-right">
          <span>Mix:</span>
          <div className="spark-line">
            {sparkBars.map((b, idx) => (
              <span key={idx} className={`spark-bar ${b.cls}`} style={{ height: `${b.h}px` }} />
            ))}
          </div>
        </div>
      </div>
    </article>
  )
}

export default App
