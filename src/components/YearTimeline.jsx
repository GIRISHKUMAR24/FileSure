import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { COMPANY, buildTimeline, yearStory } from '../data/parseFilings'
import { formatLakhs, formatLakhsExact, formatPct, formatPctPlain } from '../data/format'

const INITIAL_YEAR_INDEX = 5 // FY 2021-22: balances left & right crate fans with gap + both anomalies visible
const DRAG_THRESHOLD_PX = 8
const SWIPE_COMMIT_PX = 48
const AUTO_ROTATE_MS = 3200

function getYearFlags(entry) {
  const warningEvents = entry.events.filter((e) => e.flagTone === 'warning')
  const hasWarning = warningEvents.length > 0 || entry.row.late || entry.row.unitRelabelled
  const isMissing = !entry.row.hasAccounts
  const isRevised = Boolean(entry.row.revised)
  const isLoss = entry.row.hasAccounts && (entry.row.profitLakhs ?? 0) < 0

  let badge = null
  if (isMissing) badge = { text: 'No accounts', tone: 'muted' }
  else if (entry.row.unitRelabelled) badge = { text: 'Unit relabelled', tone: 'warn' }
  else if (entry.row.late && warningEvents.length > 1) badge = { text: 'Late · Loan gap', tone: 'warn' }
  else if (entry.row.late) badge = { text: 'Late filing', tone: 'warn' }
  else if (warningEvents.length > 0) badge = { text: 'Chronology flag', tone: 'warn' }
  else if (isRevised) badge = { text: 'Revised filing', tone: 'info' }
  else if (isLoss) badge = { text: 'Net loss', tone: 'muted' }

  return { hasWarning, isMissing, isRevised, isLoss, badge }
}

/** True-perspective 3D record-crate transform for slot offset `delta` from active index. */
function getSleeveTransform(delta, isCompact, dragOffsetPx) {
  const abs = Math.abs(delta)
  const sign = delta === 0 ? 0 : delta > 0 ? 1 : -1

  // Horizontal drag adds a subtle live scrub response before releasing
  const liveDrag = Math.max(-72, Math.min(72, dragOffsetPx * 0.45))

  if (delta === 0) {
    return {
      transform: `translate3d(${liveDrag.toFixed(1)}px, 0px, 40px) rotateY(${(-liveDrag * 0.08).toFixed(2)}deg) scale(1)`,
      opacity: 1,
      zIndex: 30,
      pointerEvents: 'auto',
    }
  }

  // Tighter fan on mobile (< 640px) so sleeves stay framed inside 360px
  const steps = isCompact
    ? [0, 108, 178, 224, 256]
    : [0, 186, 286, 368, 434]
  const angles = [0, 34, 46, 54, 60]
  const depths = [40, -110, -205, -285, -355]
  const scales = [1, 0.9, 0.81, 0.73, 0.66]

  const clamped = Math.min(4, abs)
  const baseX = steps[clamped] * sign + (isCompact ? liveDrag * 0.45 : liveDrag * 0.65)
  const rotateY = -sign * angles[clamped]
  const translateZ = depths[clamped]
  const scale = scales[clamped]
  const opacity = abs > 4 ? 0 : Math.max(0.32, 1 - abs * 0.14)

  // Slight horizontal shift right on the first right-side sleeve so the active vinyl disc breathes
  const discClearance = !isCompact && delta > 0 ? 28 : 0

  return {
    transform: `translate3d(${(baseX + discClearance).toFixed(1)}px, ${(abs * 3).toFixed(1)}px, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
    opacity,
    zIndex: Math.max(1, 25 - abs * 4),
    pointerEvents: abs <= 4 ? 'auto' : 'none',
  }
}

function SleeveMiniVisual({ entry, allYears, index, maxRevenue, maxAbsProfit }) {
  const { row } = entry
  const { hasWarning, isMissing } = getYearFlags(entry)

  if (isMissing) {
    return (
      <div className="sleeve-photo-missing">
        <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted">
          Empty sleeve
        </span>
        <span className="mt-1 font-display text-sm italic text-ink/75">
          No accounts filed
        </span>
        <span className="mt-1 text-[10px] text-muted">
          {entry.events.length} non-account {entry.events.length === 1 ? 'event' : 'events'}
        </span>
      </div>
    )
  }

  const W = 216
  const H = 104
  const baselineY = 82
  const maxBarUp = 48
  const maxBarDown = 14

  const revRatio = Math.min(1, Math.max(0.08, (row.revenueLakhs ?? 0) / maxRevenue))
  const revH = revRatio * maxBarUp

  const profitVal = row.profitLakhs ?? 0
  const profRatio = Math.min(1, Math.abs(profitVal) / maxAbsProfit)
  const profH =
    profitVal >= 0
      ? Math.max(5, profRatio * (maxBarUp * 0.72))
      : Math.max(6, profRatio * maxBarDown)
  const profY = profitVal >= 0 ? baselineY - profH : baselineY

  const sparkPoints = allYears.map((item, i) => {
    if (!item.row.hasAccounts) return null
    const x = 14 + (i / Math.max(1, allYears.length - 1)) * (W - 28)
    const y = 26 - ((item.row.revenueLakhs ?? 0) / maxRevenue) * 16
    return { x, y }
  })

  const segments = []
  let current = []
  for (const pt of sparkPoints) {
    if (!pt) {
      if (current.length > 0) segments.push(current)
      current = []
    } else {
      current.push(pt)
    }
  }
  if (current.length > 0) segments.push(current)
  const currentPt = sparkPoints[index]

  return (
    <div className="sleeve-photo">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-full w-full"
        aria-hidden="true"
        preserveAspectRatio="xMidYMid meet"
      >
        {segments.map((seg, si) => (
          <polyline
            key={si}
            fill="none"
            stroke="var(--chart-axis)"
            strokeOpacity="0.48"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={seg.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
          />
        ))}
        {currentPt && (
          <circle
            cx={currentPt.x}
            cy={currentPt.y}
            r="3.6"
            fill={hasWarning ? 'var(--chart-warn)' : 'var(--chart-revenue)'}
          />
        )}

        <line
          x1="14"
          y1={baselineY}
          x2={W - 14}
          y2={baselineY}
          stroke="var(--chart-axis)"
          strokeOpacity="0.42"
          strokeWidth="1"
          strokeDasharray="3 3"
        />

        <rect
          x="58"
          y={baselineY - revH}
          width="38"
          height={revH}
          rx="3"
          fill={entry.row.unitRelabelled ? 'var(--chart-warn)' : 'var(--chart-revenue)'}
        />
        <rect
          x="120"
          y={profY}
          width="38"
          height={profH}
          rx="3"
          fill={profitVal < 0 ? 'var(--chart-warn)' : 'var(--chart-profit)'}
          fillOpacity={profitVal < 0 ? 0.88 : 0.95}
        />

        <text
          x="77"
          y="97"
          textAnchor="middle"
          fontSize="8.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fill="var(--chart-axis)"
        >
          REV
        </text>
        <text
          x="139"
          y="97"
          textAnchor="middle"
          fontSize="8.5"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fill="var(--chart-axis)"
        >
          PROFIT
        </text>
      </svg>
    </div>
  )
}

function ArrowIcon({ direction }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      className={direction === 'prev' ? 'rotate-180' : ''}
    >
      <path
        d="M6 3.5L10.5 8L6 12.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function YearDetailPanel({ entry, index, total, onPrev, onNext, onClose }) {
  const { fy, row, events } = entry
  const { hasWarning, isMissing, isRevised } = getYearFlags(entry)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={`year-detail-title-${fy}`}
      className="overlay-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm sm:p-6"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        key={fy}
        id={`year-detail-${fy}`}
        aria-live="polite"
        className="card detail-fade-in relative max-h-[88vh] w-full max-w-2xl overflow-y-auto p-5 shadow-2xl sm:p-7"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close year details"
          title="Close"
          className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-paper text-muted transition-colors hover:border-accent/40 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path
              d="M3 3l8 8M11 3l-8 8"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
            />
          </svg>
        </button>

        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5 pr-10">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <p className="eyebrow">
                Year detail · {index + 1} of {total}
              </p>
              {isMissing && (
                <span className="rounded-full border border-line bg-paper px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
                  No accounts filed
                </span>
              )}
              {hasWarning && (
                <span className="rounded-full border border-warn/30 bg-warn-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-warn">
                  Anomaly flagged
                </span>
              )}
              {isRevised && (
                <span className="rounded-full border border-accent/25 bg-accent-soft px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent">
                  Revised filing
                </span>
              )}
            </div>
            <h3
              id={`year-detail-title-${fy}`}
              className="mt-1.5 font-display text-2xl leading-tight sm:text-3xl num"
            >
              FY {fy}
            </h3>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onPrev}
              aria-label="Previous financial year"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-paper text-ink transition-colors hover:border-accent/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ArrowIcon direction="prev" />
            </button>
            <button
              type="button"
              onClick={onNext}
              aria-label="Next financial year"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-paper text-ink transition-colors hover:border-accent/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <ArrowIcon direction="next" />
            </button>
          </div>
        </div>

        <p className="mt-5 max-w-3xl text-[15px] leading-relaxed text-ink">{yearStory(row)}</p>

        {row.hasAccounts ? (
          <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-line bg-paper px-3.5 py-2.5">
              <dt className="eyebrow">Revenue</dt>
              <dd className="mt-1 font-display text-lg leading-tight num">
                {formatLakhsExact(row.revenueLakhs)}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-paper px-3.5 py-2.5">
              <dt className="eyebrow">Profit</dt>
              <dd className="mt-1 font-display text-lg leading-tight num">
                {formatLakhsExact(row.profitLakhs)}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-paper px-3.5 py-2.5">
              <dt className="eyebrow">Net margin</dt>
              <dd className="mt-1 font-display text-lg leading-tight num">
                {formatPctPlain(row.marginPct)}
              </dd>
            </div>
            <div className="rounded-lg border border-line bg-paper px-3.5 py-2.5">
              <dt className="eyebrow">YoY revenue</dt>
              <dd className="mt-1 font-display text-lg leading-tight num">
                {row.yoyRevenuePct === null ? '—' : formatPct(row.yoyRevenuePct)}
              </dd>
            </div>
          </dl>
        ) : (
          <div className="mt-5 rounded-lg border border-dashed border-line bg-paper/60 px-4 py-3 text-[13px] text-muted">
            No accounts filing exists for FY {fy}. Only non-accounts filings dated in this year appear below.
          </div>
        )}

        {events.length > 0 && (
          <div className="mt-6">
            <p className="eyebrow mb-3">
              {events.length} {events.length === 1 ? 'filing' : 'filings'} in date order
            </p>
            <ul className="space-y-3 border-l-2 border-line pl-4">
              {events.map((event) => (
                <li key={event.id} className="rounded-lg border border-line/70 bg-paper/50 px-3.5 py-3">
                  <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm">
                    <span className="font-semibold text-ink">{event.dateLabel}</span>
                    <span className="text-muted">· {event.form}</span>
                    <span className="rounded border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                      {event.id}
                    </span>
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{event.detail}</p>
                  {event.flag && (
                    <p
                      className={`mt-2 rounded-md border px-2.5 py-1.5 text-[12px] leading-snug ${
                        event.flagTone === 'warning'
                          ? 'border-warn/30 bg-warn-soft text-warn'
                          : 'border-line bg-surface text-muted'
                      }`}
                    >
                      {event.flag}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  )
}

function YearListView({ years }) {
  return (
    <ol className="mt-8">
      {years.map(({ fy, row, events }) => (
        <li
          key={fy}
          className="grid gap-4 border-t border-line py-8 md:grid-cols-[11rem_1fr] md:gap-10"
        >
          <div>
            <p className="font-display text-2xl leading-none num">FY {fy}</p>
            <p className="eyebrow mt-2">
              {events.length} {events.length === 1 ? 'filing' : 'filings'}
            </p>

            {row.hasAccounts ? (
              <dl className="mt-3 space-y-1 text-[13px] num">
                <div className="flex gap-2">
                  <dt className="text-muted">Revenue</dt>
                  <dd>{formatLakhs(row.revenueLakhs)}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-muted">Profit</dt>
                  <dd>{formatLakhs(row.profitLakhs)}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-muted">Margin</dt>
                  <dd>{formatPctPlain(row.marginPct)}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-[13px] text-muted">No accounts filing</p>
            )}
          </div>

          <div>
            <p className="text-[15px] leading-relaxed">{yearStory(row)}</p>

            {events.length > 0 && (
              <ul className="mt-4 space-y-4 border-l border-line pl-4">
                {events.map((event) => (
                  <li key={event.id}>
                    <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <span className="font-medium">{event.dateLabel}</span>
                      <span className="text-muted">· {event.form}</span>
                      <span className="font-mono text-[11px] text-muted">{event.id}</span>
                    </p>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted">{event.detail}</p>
                    {event.flag && (
                      <p
                        className={`mt-1 text-[12px] leading-snug ${
                          event.flagTone === 'warning' ? 'text-warn' : 'text-muted'
                        }`}
                      >
                        {event.flag}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </li>
      ))}
    </ol>
  )
}

export default function YearTimeline() {
  const years = useMemo(() => buildTimeline(), [])
  const totalYears = years.length
  const safeInitial = Math.min(INITIAL_YEAR_INDEX, Math.max(0, totalYears - 1))

  const [view, setView] = useState('crate') // 'crate' | 'list'
  const [selectedIndex, setSelectedIndex] = useState(safeInitial)
  const [detailOpen, setDetailOpen] = useState(false)
  const [isHoveringCrate, setIsHoveringCrate] = useState(false)
  const [isCompact, setIsCompact] = useState(false)
  const [dragOffset, setDragOffset] = useState(0)
  const [isDragging, setIsDragging] = useState(false)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)

  const dragRef = useRef({ active: false, startX: 0, moved: false, pointerId: null })
  const suppressClickRef = useRef(false)

  const { maxRevenue, maxAbsProfit } = useMemo(() => {
    const rev = Math.max(
      1,
      ...years.map((y) => (y.row.hasAccounts ? (y.row.revenueLakhs ?? 0) : 0)),
    )
    const prof = Math.max(
      1,
      ...years.map((y) => (y.row.hasAccounts ? Math.abs(y.row.profitLakhs ?? 0) : 0)),
    )
    return { maxRevenue: rev, maxAbsProfit: prof }
  }, [years])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)')
    const sync = () => setIsCompact(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = () => setPrefersReducedMotion(mq.matches)
    sync()
    mq.addEventListener?.('change', sync)
    return () => mq.removeEventListener?.('change', sync)
  }, [])

  // Close overlay on Escape and lock background scroll while open
  useEffect(() => {
    if (!detailOpen) return undefined
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event) => {
      if (event.key === 'Escape') setDetailOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [detailOpen])

  // Keep the 3D sleeve crate rotating automatically (pauses on hover, drag, open details, or reduced motion)
  useEffect(() => {
    if (view !== 'crate' || totalYears <= 1 || isHoveringCrate || isDragging || detailOpen || prefersReducedMotion) {
      return undefined
    }
    const timer = window.setInterval(() => {
      setSelectedIndex((prev) => (prev + 1) % totalYears)
    }, AUTO_ROTATE_MS)
    return () => window.clearInterval(timer)
  }, [view, totalYears, isHoveringCrate, isDragging, detailOpen, prefersReducedMotion])

  const selectYear = useCallback(
    (index) => {
      const next = ((index % totalYears) + totalYears) % totalYears
      setSelectedIndex(next)
    },
    [totalYears],
  )

  const handlePrev = useCallback(() => {
    selectYear(selectedIndex - 1)
  }, [selectYear, selectedIndex])

  const handleNext = useCallback(() => {
    selectYear(selectedIndex + 1)
  }, [selectYear, selectedIndex])

  const handleKeyDown = useCallback(
    (event) => {
      if (view !== 'crate') return
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        handlePrev()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        handleNext()
      }
    },
    [view, handlePrev, handleNext],
  )

  // Pointer drag / swipe navigation on the 3D record crate
  const handlePointerDown = (event) => {
    if (event.button !== undefined && event.button !== 0) return
    dragRef.current = {
      active: true,
      startX: event.clientX,
      moved: false,
      pointerId: event.pointerId,
    }
    suppressClickRef.current = false
  }

  const handlePointerMove = (event) => {
    if (!dragRef.current.active) return
    const dx = event.clientX - dragRef.current.startX
    if (!dragRef.current.moved && Math.abs(dx) > DRAG_THRESHOLD_PX) {
      dragRef.current.moved = true
      setIsDragging(true)
    }
    if (dragRef.current.moved) {
      setDragOffset(dx)
    }
  }

  const finishDrag = (event) => {
    if (!dragRef.current.active) return
    const dx = event.clientX - dragRef.current.startX
    const wasMoved = dragRef.current.moved
    dragRef.current.active = false
    dragRef.current.moved = false
    setIsDragging(false)
    setDragOffset(0)

    if (wasMoved) {
      suppressClickRef.current = true
      if (dx <= -SWIPE_COMMIT_PX) {
        handleNext()
      } else if (dx >= SWIPE_COMMIT_PX) {
        handlePrev()
      }
      window.setTimeout(() => {
        suppressClickRef.current = false
      }, 60)
    }
  }

  const selectedEntry = years[selectedIndex]
  const selectedFlags = selectedEntry ? getYearFlags(selectedEntry) : null

  return (
    <section
      aria-labelledby="timeline-heading"
      className="scroll-mt-8"
      onKeyDown={handleKeyDown}
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Year by year</p>
          <h2 id="timeline-heading" className="section-title mt-1">
            What was filed, and when
          </h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">
            Every unique filing, in the financial year it belongs to, in date order.{' '}
            {view === 'crate'
              ? 'Flip through the 3D sleeve crate by clicking any jacket, dragging, or using the arrow controls.'
              : 'The figures beside each year are the normalised accounts; the notes under them are the events as filed.'}
          </p>
        </div>

        <div role="group" aria-label="Timeline view" className="segmented">
          <button
            type="button"
            aria-pressed={view === 'crate'}
            onClick={() => setView('crate')}
          >
            Sleeve Crate
          </button>
          <button
            type="button"
            aria-pressed={view === 'list'}
            onClick={() => setView('list')}
          >
            List View
          </button>
        </div>
      </div>

      {view === 'list' ? (
        <YearListView years={years} />
      ) : (
        <div className="mt-8">
          {/* 3D Record-Crate Stage */}
          <div
            role="region"
            aria-roledescription="carousel"
            aria-label="Financial year sleeves"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishDrag}
            onPointerCancel={finishDrag}
            onMouseEnter={() => setIsHoveringCrate(true)}
            onMouseLeave={() => setIsHoveringCrate(false)}
            className="crate-stage rounded-2xl border border-line bg-surface/40"
          >
            <div className="crate-floor-shadow" aria-hidden="true" />

            <div className="crate-track">
              {years.map((entry, index) => {
                const { row, events } = entry
                const { hasWarning, isMissing, badge } = getYearFlags(entry)
                const delta = index - selectedIndex
                const isActive = delta === 0
                const style = getSleeveTransform(delta, isCompact, dragOffset)
                const countLabel = `${events.length} ${events.length === 1 ? 'filing' : 'filings'}`
                const revLabel = row.hasAccounts ? formatLakhs(row.revenueLakhs) : 'No accounts filing'
                const volLabel = `VOL. ${String(index + 1).padStart(2, '0')}`

                return (
                  <div
                    key={entry.fy}
                    data-active={isActive ? 'true' : 'false'}
                    data-dragging={isDragging ? 'true' : 'false'}
                    className="sleeve-slot"
                    style={style}
                  >
                    {/* Pulled-out vinyl / margin disc (visible on active sleeve when accounts exist) */}
                    {!isMissing && (
                      <div aria-hidden="true" className="sleeve-disc">
                        <div className="flex flex-col items-center justify-center rounded-full pr-0.5 text-center">
                          <span
                            className="font-mono text-[7px] uppercase tracking-[0.14em]"
                            style={{ color: '#cbbfa8' }}
                          >
                            Margin
                          </span>
                          <span
                            className="font-display text-[12px] font-semibold leading-tight num"
                            style={{ color: '#f5f0e6' }}
                          >
                            {formatPctPlain(row.marginPct)}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Physical book / record sleeve jacket */}
                    <button
                      type="button"
                      aria-pressed={isActive}
                      aria-controls={`year-detail-${entry.fy}`}
                      aria-label={`Inspect FY ${entry.fy}: ${revLabel}, ${countLabel}${
                        hasWarning ? ', anomaly flagged' : isMissing ? ', missing accounts' : ''
                      }`}
                      onClick={() => {
                        if (suppressClickRef.current) return
                        selectYear(index)
                        setDetailOpen(true)
                      }}
                      className={`sleeve-cover ${isMissing ? 'sleeve-cover-missing' : ''}`}
                    >
                      <span aria-hidden="true" className="sleeve-spine" />
                      <span aria-hidden="true" className="sleeve-edge" />

                      {/* Top sleeve catalog line & hype sticker */}
                      <div className="flex items-start justify-between gap-2 pl-2">
                        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-muted num">
                          {volLabel}
                          {row.filingId ? ` · ${row.filingId}` : ''}
                        </span>
                        {badge ? (
                          <span
                            className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-[0.06em] ${
                              badge.tone === 'warn'
                                ? 'border border-warn/35 bg-warn-soft text-warn'
                                : badge.tone === 'info'
                                  ? 'border border-accent/25 bg-accent-soft text-accent'
                                  : 'border border-line bg-paper text-muted'
                            }`}
                          >
                            {badge.text}
                          </span>
                        ) : (
                          <span className="font-mono text-[9.5px] text-muted num">
                            {countLabel}
                          </span>
                        )}
                      </div>

                      {/* Main FY title */}
                      <div className="mt-1 pl-2">
                        <h3 className="font-display text-[24px] leading-none text-ink sm:text-[27px] num">
                          FY {entry.fy}
                        </h3>
                      </div>

                      {/* Sleeve artwork: mini revenue/profit bars + series sparkline */}
                      <div className="my-2 pl-2">
                        <SleeveMiniVisual
                          entry={entry}
                          allYears={years}
                          index={index}
                          maxRevenue={maxRevenue}
                          maxAbsProfit={maxAbsProfit}
                        />
                      </div>

                      {/* Bottom sleeve ledger footer */}
                      {row.hasAccounts ? (
                        <dl className="flex items-baseline justify-between gap-2 border-t border-line pt-2 pl-2 num">
                          <div>
                            <dt className="text-[9px] font-semibold uppercase tracking-[0.1em] text-muted">
                              Revenue
                            </dt>
                            <dd className="font-display text-[15px] leading-tight text-ink">
                              {formatLakhs(row.revenueLakhs)}
                            </dd>
                          </div>
                          <div className="text-right">
                            <dt className="text-[9px] font-semibold uppercase tracking-[0.1em] text-muted">
                              Profit
                            </dt>
                            <dd
                              className={`font-display text-[15px] leading-tight ${
                                (row.profitLakhs ?? 0) < 0 ? 'text-warn' : 'text-ink'
                              }`}
                            >
                              {formatLakhs(row.profitLakhs)}
                            </dd>
                          </div>
                        </dl>
                      ) : (
                        <div className="flex items-baseline justify-between gap-2 border-t border-dashed border-line pt-2 pl-2">
                          <span className="text-[11px] font-medium text-muted">
                            No accounts filing
                          </span>
                          <span className="font-mono text-[10px] text-muted num">{countLabel}</span>
                        </div>
                      )}
                    </button>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Prev / Next circular arrows + "Now playing" active sleeve caption */}
          {selectedEntry && (
            <div className="mt-5 flex flex-col items-center gap-3 text-center">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous financial year sleeve"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm transition-all hover:border-accent hover:text-accent active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                >
                  <ArrowIcon direction="prev" />
                </button>

                <span className="font-mono text-xs tracking-[0.14em] text-muted num">
                  {String(selectedIndex + 1).padStart(2, '0')} / {String(totalYears).padStart(2, '0')}
                </span>

                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next financial year sleeve"
                  className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-sm transition-all hover:border-accent hover:text-accent active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-paper"
                >
                  <ArrowIcon direction="next" />
                </button>
              </div>

              <div>
                <p className="font-display text-xl leading-tight text-ink num">
                  FY {selectedEntry.fy}
                  {selectedFlags?.hasWarning && (
                    <span className="ml-2 inline-block align-middle rounded-full border border-warn/35 bg-warn-soft px-2 py-0.5 font-sans text-[10px] font-semibold uppercase tracking-wide text-warn">
                      {selectedFlags.badge?.text}
                    </span>
                  )}
                </p>
                <p className="mt-1 text-[13px] text-muted">
                  {COMPANY.name} ·{' '}
                  {selectedEntry.row.hasAccounts
                    ? `${formatLakhs(selectedEntry.row.revenueLakhs)} revenue`
                    : 'No accounts filing'}{' '}
                  · {selectedEntry.events.length}{' '}
                  {selectedEntry.events.length === 1 ? 'filing' : 'filings'}
                </p>
              </div>
            </div>
          )}

          {/* Year scrubber bar directly underneath the caption */}
          <div className="mt-5 hidden rounded-xl border border-line bg-surface px-3 py-2 md:block">
            <div className="flex items-center justify-between gap-1.5">
              {years.map((entry, index) => {
                const { hasWarning, isMissing } = getYearFlags(entry)
                const isSelected = index === selectedIndex
                return (
                  <button
                    key={entry.fy}
                    type="button"
                    onClick={() => selectYear(index)}
                    aria-pressed={isSelected}
                    className={`group flex flex-1 flex-col items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                      isSelected ? 'bg-accent' : 'text-muted hover:bg-paper hover:text-ink'
                    }`}
                    style={isSelected ? { color: 'rgb(var(--c-on-accent))' } : undefined}
                  >
                    <span className="flex items-center gap-1 font-mono num">
                      {entry.fy.slice(2)}
                      {hasWarning && (
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full"
                          style={{
                            backgroundColor: 'var(--chart-warn)',
                            boxShadow: isSelected
                              ? '0 0 0 1px rgb(var(--c-on-accent) / 0.55)'
                              : undefined,
                          }}
                        />
                      )}
                    </span>
                    <span className="flex h-2 w-full items-end justify-center">
                      {isMissing ? (
                        <span
                          className={`h-1 w-6 rounded-full border border-dashed ${
                            isSelected ? '' : 'border-muted/60'
                          }`}
                          style={
                            isSelected
                              ? { borderColor: 'rgb(var(--c-on-accent) / 0.7)' }
                              : undefined
                          }
                        />
                      ) : (
                        <span
                          className="rounded-full transition-all"
                          style={{
                            width: `${Math.max(
                              18,
                              Math.round(((entry.row.revenueLakhs ?? 0) / maxRevenue) * 100),
                            )}%`,
                            height: '4px',
                            backgroundColor: isSelected
                              ? 'currentColor'
                              : hasWarning
                                ? 'var(--chart-warn)'
                                : 'var(--chart-revenue)',
                            opacity: isSelected ? 0.9 : 0.7,
                          }}
                        />
                      )}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Selected Year Detail Panel (opens on card click, fades in smoothly, closable via ×) */}
          {detailOpen && selectedEntry && (
            <YearDetailPanel
              entry={selectedEntry}
              index={selectedIndex}
              total={totalYears}
              onPrev={handlePrev}
              onNext={handleNext}
              onClose={() => setDetailOpen(false)}
            />
          )}
        </div>
      )}
    </section>
  )
}
