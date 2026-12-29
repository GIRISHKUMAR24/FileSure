import { useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { buildSeries } from '../data/parseFilings'
import { formatLakhsExact, formatPct, formatPctPlain, nf } from '../data/format'
import { THEME_CHARTS } from '../themes.js'

const ANOMALY_SHORT_FY = '23-24'

function AnomalyDot({ cx, cy, value, payload, baseColor, baseRadius, warnColor, surfaceColor, showWarning }) {
  if (cx === undefined || cy === undefined || value === null || value === undefined) return null
  const isAnomaly = showWarning && payload?.short === ANOMALY_SHORT_FY
  if (isAnomaly) {
    return (
      <circle
        cx={cx}
        cy={cy}
        r={5}
        fill={warnColor}
        stroke={surfaceColor}
        strokeWidth={2}
      />
    )
  }
  return <circle cx={cx} cy={cy} r={baseRadius} strokeWidth={0} fill={baseColor} />
}

function TooltipRow({ label, value }) {
  return (
    <div className="flex items-baseline justify-between gap-6">
      <dt className="text-muted">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  )
}

/** One tooltip for all three charts: every figure in its exact normalised unit. */
function ChartTooltip({ active, payload }) {
  if (!active || !payload || payload.length === 0) return null
  const row = payload[0].payload.row

  return (
    <div className="max-w-[17rem] rounded-lg border border-line bg-surface px-3 py-2.5 shadow-lg">
      <p className="eyebrow">FY {row.fy}</p>

      {!row.hasAccounts ? (
        <p className="mt-1.5 text-[13px] leading-snug text-muted">
          No accounts filing exists for this year — the series skips it.
        </p>
      ) : (
        <dl className="mt-1.5 space-y-1 text-[13px] num">
          <TooltipRow label="Revenue" value={formatLakhsExact(row.revenueLakhs)} />
          <TooltipRow label="Profit" value={formatLakhsExact(row.profitLakhs)} />
          <TooltipRow label="Net margin" value={formatPctPlain(row.marginPct)} />
          <TooltipRow
            label="Revenue growth"
            value={
              row.yoyRevenuePct === null
                ? '—'
                : `${formatPct(row.yoyRevenuePct)} vs FY${row.yoyBaselineFy}`
            }
          />
        </dl>
      )}

      {row.unitRelabelled && (
        <p className="mt-2 border-t border-line pt-2 text-[11px] leading-snug text-warn">
          Unit relabelled from “{row.unitAsFiled}” to “{row.unitUsed}”. As filed: revenue{' '}
          {row.revenueAsFiled}, profit {row.profitAsFiled}.
        </p>
      )}

      {row.revised && (
        <p className="mt-2 border-t border-line pt-2 text-[11px] leading-snug text-muted">
          Revised filing — supersedes {row.revisionOfId}.
        </p>
      )}
    </div>
  )
}

function ChartCard({ title, subtitle, legend, children }) {
  return (
    <figure className="card p-4 sm:p-6">
      <figcaption className="mb-4">
        <h3 className="font-display text-lg leading-tight sm:text-xl">{title}</h3>
        <p className="mt-1 text-[13px] leading-snug text-muted">{subtitle}</p>
      </figcaption>
      {legend && <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1">{legend}</div>}
      <div className="h-[280px] w-full sm:h-[300px]">{children}</div>
    </figure>
  )
}

function LegendKey({ color, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted">
      <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      {label}
    </span>
  )
}

export default function FinancialCharts({ theme = 'light' }) {
  const [mode, setMode] = useState('normalized')
  const palette = THEME_CHARTS[theme] ?? THEME_CHARTS.light
  const axisTick = { fontSize: 11, fill: palette.axis }
  const cursorFill = { fill: palette.cursorFill }
  const showAnomalyMarker = mode === 'asFiled' && palette.showAnomalyOverlay

  const normalized = useMemo(() => buildSeries({ applyUnitOverride: true }), [])
  const asFiled = useMemo(() => buildSeries({ applyUnitOverride: false }), [])
  const series = mode === 'normalized' ? normalized : asFiled

  const chartData = useMemo(
    () =>
      series.map((row) => ({
        fy: row.fy,
        short: row.fy.slice(2),
        revenue: row.revenueLakhs,
        profit: row.profitLakhs,
        margin: row.marginPct,
        growth: row.yoyRevenuePct,
        row,
      })),
    [series],
  )

  const asFiledYear = asFiled.find((row) => row.fy === '2023-24')
  const asFiledNext = asFiled.find((row) => row.fy === '2024-25')
  const normalizedYear = normalized.find((row) => row.fy === '2023-24')
  const missingYears = normalized.filter((row) => !row.hasAccounts)

  return (
    <section aria-labelledby="charts-heading" className="scroll-mt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">The numbers</p>
          <h2 id="charts-heading" className="section-title mt-1">
            Eight years of accounts, one unit
          </h2>
        </div>

        <div
          role="group"
          aria-label="FY2023-24 unit treatment"
          className="segmented"
        >
          <button
            type="button"
            aria-pressed={mode === 'normalized'}
            onClick={() => setMode('normalized')}
          >
            Normalized (recommended)
          </button>
          <button
            type="button"
            aria-pressed={mode === 'asFiled'}
            onClick={() => setMode('asFiled')}
          >
            As filed (uncorrected)
          </button>
        </div>
      </div>

      <p
        className={`mt-4 rounded-lg border px-4 py-3 text-[13px] leading-relaxed ${
          mode === 'normalized'
            ? 'border-line bg-surface text-muted'
            : 'border-warn/30 bg-warn-soft text-ink'
        }`}
      >
        {mode === 'normalized' ? (
          <>
            FY2023-24 is read as crores — revenue {formatLakhsExact(normalizedYear?.revenueLakhs)},
            profit {formatLakhsExact(normalizedYear?.profitLakhs)} — an assumption, explained in the
            data audit below. The raw values and the “lakhs” label are untouched in the file.
            {missingYears.length > 0 && (
              <>
                {' '}
                {missingYears.map((row) => `FY${row.fy}`).join(', ')} has no accounts filing, so the
                line breaks there and the following year&rsquo;s growth is measured against the year
                before the gap.
              </>
            )}
          </>
        ) : (
          <>
            FY2023-24 is shown exactly as filed: revenue {formatLakhsExact(asFiledYear?.revenueLakhs)},
            profit {formatLakhsExact(asFiledYear?.profitLakhs)}. That reads as{' '}
            {formatPct(asFiledYear?.yoyRevenuePct)} revenue in FY2023-24 and then{' '}
            {formatPct(asFiledNext?.yoyRevenuePct)} in FY2024-25 — the evidence behind the relabel.
            Switch back to see the series the page uses.
          </>
        )}
      </p>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <div className="lg:col-span-2">
          <ChartCard
            title="Revenue and profit"
            subtitle="₹ lakhs, both series on one scale so the gap between revenue and profit is honest. The line breaks at years with no accounts filing."
            legend={
              <>
                <LegendKey color={palette.revenue} label="Revenue" />
                <LegendKey color={palette.profit} label="Profit" />
                {showAnomalyMarker && (
                  <LegendKey color={palette.warn} label="S1239 as filed (uncorrected)" />
                )}
              </>
            }
          >
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={chartData} margin={{ top: 8, right: 22, bottom: 0, left: -12 }}>
                <CartesianGrid stroke={palette.grid} vertical={false} />
                <XAxis
                  dataKey="short"
                  tick={axisTick}
                  tickLine={false}
                  axisLine={{ stroke: palette.axis }}
                  interval="preserveStartEnd"
                  tickMargin={8}
                />
                <YAxis
                  tick={axisTick}
                  tickLine={false}
                  axisLine={false}
                  width={56}
                  tickFormatter={(value) => nf(Number(value), 0)}
                />
                <Tooltip content={<ChartTooltip />} cursor={cursorFill} />
                <ReferenceLine y={0} stroke={palette.axis} strokeWidth={1} />
                {showAnomalyMarker && (
                  <ReferenceLine
                    x={ANOMALY_SHORT_FY}
                    stroke={palette.warn}
                    strokeDasharray="4 4"
                    strokeWidth={1.5}
                    label={{
                      value: 'S1239 as filed',
                      position: 'insideTopRight',
                      fill: palette.warn,
                      fontSize: 11,
                      fontWeight: 600,
                      offset: 6,
                    }}
                  />
                )}
                <Bar
                  dataKey="revenue"
                  name="Revenue"
                  fill={palette.revenue}
                  radius={[3, 3, 0, 0]}
                  maxBarSize={44}
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.fy}
                      fill={
                        showAnomalyMarker && entry.short === ANOMALY_SHORT_FY
                          ? palette.warn
                          : palette.revenue
                      }
                    />
                  ))}
                </Bar>
                <Line
                  dataKey="profit"
                  name="Profit"
                  stroke={palette.profit}
                  strokeWidth={2.5}
                  dot={(props) => (
                    <AnomalyDot
                      key={props.payload?.fy ?? props.index}
                      {...props}
                      baseColor={palette.profit}
                      baseRadius={3.5}
                      warnColor={palette.warn}
                      surfaceColor={palette.surface}
                      showWarning={showAnomalyMarker}
                    />
                  )}
                  activeDot={{ r: 5.5 }}
                  connectNulls={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        <ChartCard
          title="Net margin"
          subtitle="Profit as a share of revenue, %. Negative years fall below the zero line."
          legend={<LegendKey color={palette.margin} label="Net margin" />}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 22, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={palette.grid} vertical={false} />
              <XAxis
                dataKey="short"
                tick={axisTick}
                tickLine={false}
                axisLine={{ stroke: palette.axis }}
                interval="preserveStartEnd"
                tickMargin={8}
              />
              <YAxis
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={56}
                tickFormatter={(value) => `${value}%`}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ stroke: palette.axis, strokeDasharray: '3 3' }} />
              <ReferenceLine y={0} stroke={palette.axis} strokeWidth={1} />
              {showAnomalyMarker && (
                <ReferenceLine
                  x={ANOMALY_SHORT_FY}
                  stroke={palette.warn}
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              )}
              <Line
                dataKey="margin"
                name="Net margin"
                stroke={palette.margin}
                strokeWidth={2}
                dot={(props) => (
                  <AnomalyDot
                    key={props.payload?.fy ?? props.index}
                    {...props}
                    baseColor={palette.margin}
                    baseRadius={3}
                    warnColor={palette.warn}
                    surfaceColor={palette.surface}
                    showWarning={showAnomalyMarker}
                  />
                )}
                activeDot={{ r: 5 }}
                connectNulls={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          title="Revenue growth"
          subtitle="Year on year, %. Measured against the previous filed year; the baseline is named on hover."
          legend={<LegendKey color={palette.growth} label="Revenue growth, YoY" />}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 8, right: 22, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={palette.grid} vertical={false} />
              <XAxis
                dataKey="short"
                tick={axisTick}
                tickLine={false}
                axisLine={{ stroke: palette.axis }}
                interval="preserveStartEnd"
                tickMargin={8}
              />
              <YAxis
                tick={axisTick}
                tickLine={false}
                axisLine={false}
                width={68}
                tickFormatter={(value) => `${nf(Number(value), 0)}%`}
              />
              <Tooltip content={<ChartTooltip />} cursor={cursorFill} />
              <ReferenceLine y={0} stroke={palette.axis} strokeWidth={1} />
              {showAnomalyMarker && (
                <ReferenceLine
                  x={ANOMALY_SHORT_FY}
                  stroke={palette.warn}
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              )}
              <Bar
                dataKey="growth"
                name="Revenue growth"
                fill={palette.growth}
                radius={[3, 3, 0, 0]}
                maxBarSize={44}
              >
                {chartData.map((entry) => (
                  <Cell
                    key={entry.fy}
                    fill={
                      showAnomalyMarker && entry.short === ANOMALY_SHORT_FY
                        ? palette.warn
                        : palette.growth
                    }
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-muted">
        Every series is built from the filings file — no figure is typed in. Hover any point for the
        exact value in ₹ lakhs. Growth is not shown for the first filed year, and a year with no
        filing shows as a gap rather than a zero.
      </p>
    </section>
  )
}
