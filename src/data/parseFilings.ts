/**
 * parseFilings.ts — the single data layer for the page.
 * ---------------------------------------------------------------------------
 * `src/data/filings.json` is imported and never mutated. Everything the UI
 * shows is derived here:
 *
 *   buildSeries()      the normalised FY-by-FY financial series (₹ lakhs)
 *   buildTimeline()    every filing as a dated event, grouped by financial year
 *   buildDataIssues()  every defect found in the file, the raw value, the
 *                      cleaned value and the rule that produced it
 *   buildKpis()        the headline cards
 *   buildTakeaways()   the sentence-level takeaways
 *
 * The canonical unit for money is ₹ lakhs. `revenueLakhs` / `profitLakhs`
 * always hold that unit; the value as filed is kept beside it.
 * ---------------------------------------------------------------------------
 */
import source from './filings.json'
import {
  formatDateLabel,
  formatLakhs,
  formatLakhsExact,
  formatPct,
  formatPctPlain,
  inr,
  nf,
} from './format'

/* ------------------------------------------------------------------------- */
/* Raw shape                                                                  */
/* ------------------------------------------------------------------------- */

export type RawFiling = {
  id: string
  form: string
  filed: string
  financial_year: string | null
  unit?: string
  revenue?: number
  profit?: number
  directors?: string[]
  capital_inr?: number
  shareholders?: number
  shares?: number
  raised_inr?: number
  lender?: string
  amount_inr?: number
  name?: string
  note?: string
}

type SourceFile = { note: string; company: string; filings: RawFiling[] }
const data = source as unknown as SourceFile

export const COMPANY = {
  name: data.company,
  /** The file's own disclaimer, shown at the top of the page. */
  disclaimer: data.note,
  rawRecordCount: data.filings.length,
}

/* ------------------------------------------------------------------------- */
/* Rules                                                                      */
/* ------------------------------------------------------------------------- */

const round = (value: number, dp = 3): number => Math.round(value * 10 ** dp) / 10 ** dp

/** Multiplier that takes a value in the given unit to ₹ lakhs. */
export const UNIT_TO_LAKHS: Record<string, number> = {
  rupees: 1e-5,
  lakhs: 1,
  crores: 100,
}

/**
 * The one judgement call in the file.
 * S1239 (FY2023-24) carries unit "lakhs" but its figures are crores:
 * as filed it implies a 98.6% revenue fall followed by a 12,522% rebound,
 * while read as crores the margin (8.6%) sits between FY2022-23 (8.5%)
 * and FY2024-25 (9.1%). Approved assumption — relabel to crores.
 */
export const UNIT_RELABEL: Record<string, { asFiled: string; treated: string }> = {
  S1239: { asFiled: 'lakhs', treated: 'crores' },
}

/** A filing later than this many months after its FY end is flagged. */
const LATE_AFTER_MONTHS = 8

/* ------------------------------------------------------------------------- */
/* Date and financial-year helpers                                            */
/* ------------------------------------------------------------------------- */

/** Accepts ISO (2019-10-29) and DD/MM/YYYY (29/10/2019); returns ISO. */
export function toISODate(value: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value)
  if (!match) return value
  const [, day, month, year] = match
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`
}

export function fyStartOf(fy: string): number {
  return Number(fy.slice(0, 4))
}

function fyLabelFromStart(start: number): string {
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

/** Financial year an event belongs to: April–March, so Jan–Mar belong to the previous start year. */
export function fyFromDate(iso: string): string {
  const year = Number(iso.slice(0, 4))
  const month = Number(iso.slice(5, 7))
  return fyLabelFromStart(month >= 4 ? year : year - 1)
}

function utc(iso: string): number {
  return Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
}

/** Months from 31 March of the FY end to the filed date. */
function monthsAfterFYEnd(fy: string, iso: string): number {
  const end = Date.UTC(fyStartOf(fy) + 1, 2, 31)
  return (utc(iso) - end) / (1000 * 60 * 60 * 24 * 30.44)
}

function monthsBetween(isoA: string, isoB: string): number {
  return Math.abs(utc(isoB) - utc(isoA)) / (1000 * 60 * 60 * 24 * 30.44)
}

/* ------------------------------------------------------------------------- */
/* Step 1 — parse dates, then de-duplicate by id                              */
/* ------------------------------------------------------------------------- */

type PreparedFiling = RawFiling & { filedISO: string; filedRaw: string }

const prepared: PreparedFiling[] = data.filings.map((filing) => ({
  ...filing,
  filedISO: toISODate(filing.filed),
  filedRaw: filing.filed,
}))

type DedupeResult = { unique: PreparedFiling[]; dropped: PreparedFiling[] }

/** S1081 is in the file twice, once with a DD/MM/YYYY date. Keep the ISO copy. */
function dedupeFilings(): DedupeResult {
  const byId = new Map<string, PreparedFiling>()
  const dropped: PreparedFiling[] = []

  for (const filing of prepared) {
    const existing = byId.get(filing.id)
    if (!existing) {
      byId.set(filing.id, filing)
      continue
    }
    const existingIsISO = /^\d{4}-\d{2}-\d{2}$/.test(existing.filedRaw)
    const incomingIsISO = /^\d{4}-\d{2}-\d{2}$/.test(filing.filedRaw)
    if (!existingIsISO && incomingIsISO) {
      dropped.push(existing)
      byId.set(filing.id, filing)
    } else {
      dropped.push(filing)
    }
  }

  return { unique: [...byId.values()], dropped }
}

/* ------------------------------------------------------------------------- */
/* Step 2 — normalise the Accounts filings                                    */
/* ------------------------------------------------------------------------- */

export type AccountsRow = {
  id: string
  fy: string
  fyStart: number
  filed: string
  filedRaw: string
  filingLagMonths: number
  late: boolean
  unitAsFiled: string
  unitUsed: string
  revenueAsFiled: number
  profitAsFiled: number
  revenueLakhs: number
  profitLakhs: number
  marginPct: number | null
  unitRelabelled: boolean
  revised: boolean
  revisionOfId: string | null
  supersededIds: string[]
}

function buildAccounts(applyUnitOverride: boolean): AccountsRow[] {
  const { unique } = dedupeFilings()
  const accounts = unique.filter((filing) => filing.form === 'Accounts')

  const byFy = new Map<string, PreparedFiling[]>()
  for (const filing of accounts) {
    const fy = filing.financial_year ?? fyFromDate(filing.filedISO)
    if (!byFy.has(fy)) byFy.set(fy, [])
    byFy.get(fy)!.push(filing)
  }

  const rows: AccountsRow[] = []

  for (const [fy, list] of byFy) {
    // A year filed more than once: the latest filed date wins.
    list.sort((a, b) => a.filedISO.localeCompare(b.filedISO))
    const canonical = list[list.length - 1]
    const superseded = list.slice(0, -1)

    const relabel = applyUnitOverride && Boolean(UNIT_RELABEL[canonical.id])
    const unitAsFiled = canonical.unit ?? 'rupees'
    const unitUsed = relabel ? UNIT_RELABEL[canonical.id].treated : unitAsFiled
    const factor = UNIT_TO_LAKHS[unitUsed] ?? 1

    const revenueAsFiled = canonical.revenue ?? 0
    const profitAsFiled = canonical.profit ?? 0
    const revenueLakhs = round(revenueAsFiled * factor)
    const profitLakhs = round(profitAsFiled * factor)
    const lag = round(monthsAfterFYEnd(fy, canonical.filedISO), 1)
    const revised = canonical.note === 'Revised'

    rows.push({
      id: canonical.id,
      fy,
      fyStart: fyStartOf(fy),
      filed: canonical.filedISO,
      filedRaw: canonical.filedRaw,
      filingLagMonths: lag,
      late: lag > LATE_AFTER_MONTHS && !revised,
      unitAsFiled,
      unitUsed,
      revenueAsFiled,
      profitAsFiled,
      revenueLakhs,
      profitLakhs,
      marginPct: revenueLakhs === 0 ? null : round((profitLakhs / revenueLakhs) * 100, 1),
      unitRelabelled: relabel,
      revised,
      revisionOfId: revised ? (superseded[0]?.id ?? null) : null,
      supersededIds: superseded.map((filing) => filing.id),
    })
  }

  rows.sort((a, b) => a.fyStart - b.fyStart)
  return rows
}

/* ------------------------------------------------------------------------- */
/* Step 3 — the FY series, gaps included, growth computed                    */
/* ------------------------------------------------------------------------- */

export type YearRow = {
  fy: string
  fyStart: number
  hasAccounts: boolean
  filingId: string | null
  filed: string | null
  filedRaw: string | null
  filingLagMonths: number | null
  late: boolean
  unitAsFiled: string | null
  unitUsed: string | null
  revenueAsFiled: number | null
  profitAsFiled: number | null
  revenueLakhs: number | null
  profitLakhs: number | null
  marginPct: number | null
  yoyRevenuePct: number | null
  yoyProfitPct: number | null
  yoyBaselineFy: string | null
  /** 0 when the previous filed year is the year immediately before. */
  yoyGapYears: number
  unitRelabelled: boolean
  revised: boolean
  revisionOfId: string | null
}

/**
 * @param options.applyUnitOverride  true (default) applies the S1239 relabel;
 *                                   false returns the series exactly as filed.
 */
export function buildSeries(options: { applyUnitOverride?: boolean } = {}): YearRow[] {
  const applyUnitOverride = options.applyUnitOverride !== false
  const accounts = buildAccounts(applyUnitOverride)
  if (accounts.length === 0) return []

  const starts = accounts.map((row) => row.fyStart)
  const firstStart = Math.min(...starts)
  const lastStart = Math.max(...starts)

  const rows: YearRow[] = []

  for (let start = firstStart; start <= lastStart; start += 1) {
    const account = accounts.find((row) => row.fyStart === start)
    rows.push({
      fy: fyLabelFromStart(start),
      fyStart: start,
      hasAccounts: Boolean(account),
      filingId: account?.id ?? null,
      filed: account?.filed ?? null,
      filedRaw: account?.filedRaw ?? null,
      filingLagMonths: account?.filingLagMonths ?? null,
      late: account?.late ?? false,
      unitAsFiled: account?.unitAsFiled ?? null,
      unitUsed: account?.unitUsed ?? null,
      revenueAsFiled: account?.revenueAsFiled ?? null,
      profitAsFiled: account?.profitAsFiled ?? null,
      revenueLakhs: account?.revenueLakhs ?? null,
      profitLakhs: account?.profitLakhs ?? null,
      marginPct: account?.marginPct ?? null,
      yoyRevenuePct: null,
      yoyProfitPct: null,
      yoyBaselineFy: null,
      yoyGapYears: 0,
      unitRelabelled: account?.unitRelabelled ?? false,
      revised: account?.revised ?? false,
      revisionOfId: account?.revisionOfId ?? null,
    })
  }

  // Growth is measured against the previous year that actually has accounts,
  // and the baseline is named so a skipped year is never hidden.
  rows.forEach((row, index) => {
    if (!row.hasAccounts || row.revenueLakhs === null || row.profitLakhs === null) return
    let previous: YearRow | null = null
    for (let j = index - 1; j >= 0; j -= 1) {
      if (rows[j].hasAccounts) {
        previous = rows[j]
        break
      }
    }
    if (!previous || previous.revenueLakhs === null || previous.profitLakhs === null) return

    row.yoyBaselineFy = previous.fy
    row.yoyGapYears = row.fyStart - previous.fyStart - 1
    row.yoyRevenuePct = round(
      ((row.revenueLakhs - previous.revenueLakhs) / previous.revenueLakhs) * 100,
      1,
    )
    row.yoyProfitPct =
      previous.profitLakhs === 0
        ? null
        : round(((row.profitLakhs - previous.profitLakhs) / Math.abs(previous.profitLakhs)) * 100, 1)
  })

  return rows
}

/* ------------------------------------------------------------------------- */
/* Step 4 — one sentence per year, generated from the row                    */
/* ------------------------------------------------------------------------- */

export function yearStory(row: YearRow): string {
  if (!row.hasAccounts || row.revenueLakhs === null || row.profitLakhs === null) {
    return 'No accounts filing exists for this year — the record simply skips it.'
  }

  const revenue = formatLakhs(row.revenueLakhs)
  const profit = formatLakhs(row.profitLakhs)
  const margin = formatPctPlain(row.marginPct)

  if (row.yoyRevenuePct === null) {
    return row.profitLakhs < 0
      ? `First accounts filing: revenue ${revenue} and a loss of ${formatLakhs(Math.abs(row.profitLakhs))}, a ${margin} net margin.`
      : `First accounts filing: revenue ${revenue}, profit ${profit}, a ${margin} net margin.`
  }

  const moved = row.yoyRevenuePct >= 0 ? 'rose' : 'fell'
  const gapNote =
    row.yoyGapYears > 0
      ? ` (against FY${row.yoyBaselineFy}, ${row.yoyGapYears + 1} years earlier)`
      : ''
  const profitPhrase =
    row.profitLakhs < 0
      ? `a loss of ${formatLakhs(Math.abs(row.profitLakhs))}`
      : `profit ${profit}`

  return `Revenue ${moved} ${nf(Math.abs(row.yoyRevenuePct), 1)}% to ${revenue}${gapNote} — ${profitPhrase}, a ${margin} net margin.`
}

/* ------------------------------------------------------------------------- */
/* Step 5 — the event timeline                                                */
/* ------------------------------------------------------------------------- */

export type TimelineEvent = {
  id: string
  date: string
  dateLabel: string
  form: string
  /** The year the filing belongs to: its stated financial_year, else the year of the filed date. */
  fy: string
  detail: string
  flag: string | null
  flagTone: 'info' | 'warning' | null
}

export type TimelineYear = {
  fy: string
  row: YearRow
  events: TimelineEvent[]
}

function describeEvent(filing: PreparedFiling, series: YearRow[]): Omit<TimelineEvent, 'id' | 'date' | 'dateLabel' | 'form'> {
  const row = series.find((year) => year.fy === (filing.financial_year ?? fyFromDate(filing.filedISO)))

  switch (filing.form) {
    case 'Incorporation': {
      const directors = filing.directors ?? []
      return {
        detail: `Incorporated with ${directors.length} directors — ${directors.join(' and ')}. Initial capital ${inr(filing.capital_inr ?? 0)}.`,
        flag: null,
        flagTone: null,
      }
    }

    case 'Accounts': {
      if (row && filing.id === row.filingId && row.revenueLakhs !== null && row.profitLakhs !== null) {
        const detail = `Accounts filed — revenue ${formatLakhsExact(row.revenueLakhs)}, profit ${formatLakhsExact(row.profitLakhs)}, net margin ${formatPctPlain(row.marginPct)}.`

        if (row.unitRelabelled) {
          return {
            detail,
            flag: `Unit relabelled from "${row.unitAsFiled}" to "${row.unitUsed}" — an assumption, see the data audit.`,
            flagTone: 'warning',
          }
        }
        if (row.revised) {
          return {
            detail,
            flag: `Revised filing — supersedes ${row.revisionOfId}.`,
            flagTone: 'info',
          }
        }
        if (row.late) {
          const slowest = Math.max(
            ...series.filter((y) => y.hasAccounts && !y.revised).map((y) => y.filingLagMonths ?? 0),
          )
          return {
            detail,
            flag:
              row.filingLagMonths === slowest
                ? `Filed ${nf(row.filingLagMonths ?? 0, 1)} months after year-end — the slowest accounts filing in the file.`
                : `Filed ${nf(row.filingLagMonths ?? 0, 1)} months after year-end.`,
            flagTone: 'warning',
          }
        }
        return { detail, flag: null, flagTone: null }
      }

      // A superseded original — kept visible, not used in the series.
      const factor = UNIT_TO_LAKHS[filing.unit ?? 'rupees'] ?? 1
      return {
        detail: `Superseded original — revenue ${formatLakhsExact(round((filing.revenue ?? 0) * factor))}, profit ${formatLakhsExact(round((filing.profit ?? 0) * factor))}.`,
        flag: 'Superseded by a later filing for the same year.',
        flagTone: 'info',
      }
    }

    case 'Annual return':
      return {
        detail: `Annual return filed — ${filing.shareholders} shareholders on record.`,
        flag: null,
        flagTone: null,
      }

    case 'Share allotment':
      return {
        detail: `${nf(filing.shares ?? 0, 0)} shares allotted for ${inr(filing.raised_inr ?? 0)} raised — ${inr((filing.raised_inr ?? 0) / (filing.shares ?? 1))} a share (implied; no face value in the file).`,
        flag: null,
        flagTone: null,
      }

    case 'Loan registered':
      return {
        detail: `${inr(filing.amount_inr ?? 0)} loan registered — lender ${filing.lender}.`,
        flag: null,
        flagTone: null,
      }

    case 'Loan repaid': {
      const registered = prepared.find((f) => f.form === 'Loan registered')
      const gap = registered ? monthsBetween(filing.filedISO, registered.filedISO) : null
      return {
        detail: `${inr(filing.amount_inr ?? 0)} repaid to ${filing.lender}.`,
        flag:
          registered && gap !== null
            ? `Dated ${nf(gap, 1)} months before the loan registration filing (${registered.id}) — the chronology does not hold.`
            : null,
        flagTone: 'warning',
      }
    }

    case 'Director left':
      return { detail: `${filing.name} left the board.`, flag: null, flagTone: null }

    case 'Director joined':
      return { detail: `${filing.name} joined the board.`, flag: null, flagTone: null }

    default:
      return { detail: `${filing.form} filed.`, flag: null, flagTone: null }
  }
}

export function buildTimeline(): TimelineYear[] {
  const series = buildSeries()
  const { unique } = dedupeFilings()

  const events: TimelineEvent[] = unique
    .map((filing) => ({
      id: filing.id,
      date: filing.filedISO,
      dateLabel: formatDateLabel(filing.filedISO),
      form: filing.form,
      // An accounts filing is filed months after its year ends, so the stated
      // financial_year wins. Event filings have none, so the date decides.
      fy: filing.financial_year ?? fyFromDate(filing.filedISO),
      ...describeEvent(filing, series),
    }))
    .sort((a, b) => a.date.localeCompare(b.date))

  const byFy = new Map<string, TimelineEvent[]>()
  for (const event of events) {
    if (!byFy.has(event.fy)) byFy.set(event.fy, [])
    byFy.get(event.fy)!.push(event)
  }

  return series.map((row) => ({ fy: row.fy, row, events: byFy.get(row.fy) ?? [] }))
}

/* ------------------------------------------------------------------------- */
/* Step 6 — the data audit                                                    */
/* ------------------------------------------------------------------------- */

export type Severity = 'critical' | 'warning' | 'info'

export type DataIssue = {
  id: string
  severity: Severity
  title: string
  filings: string[]
  field: string
  /** The value as it appears in filings.json. */
  raw: string
  /** The value after the cleaning rule. */
  cleaned: string
  rule: string
  /** True where the fix rests on a judgement rather than a mechanical rule. */
  assumption?: boolean
}

export function buildDataIssues(): DataIssue[] {
  const { unique, dropped } = dedupeFilings()
  const find = (id: string) => data.filings.find((filing) => filing.id === id)!
  const byId = (id: string) => unique.find((filing) => filing.id === id)!

  const series = buildSeries()
  const asFiledSeries = buildSeries({ applyUnitOverride: false })
  const filed = series.filter((year) => year.hasAccounts)
  const year = (list: YearRow[], fy: string) => list.find((row) => row.fy === fy)!
  const lakhsOf = (value: number | undefined, unit: string) =>
    round((value ?? 0) * (UNIT_TO_LAKHS[unit] ?? 1))

  const issues: DataIssue[] = []

  /* --- units ------------------------------------------------------------ */
  const s1014 = find('S1014')
  issues.push({
    id: 'unit-rupees',
    severity: 'warning',
    title: 'FY2016-17 accounts are reported in rupees, not lakhs',
    filings: ['S1014'],
    field: 'unit · revenue · profit',
    raw: `unit "rupees" · revenue ${nf(s1014.revenue ?? 0, 0)} · profit ${nf(s1014.profit ?? 0, 0)}`,
    cleaned: `revenue ${formatLakhsExact(lakhsOf(s1014.revenue, 'rupees'))} · profit ${formatLakhsExact(lakhsOf(s1014.profit, 'rupees'))}`,
    rule: 'Divide by 100,000. Every Accounts figure is normalised to ₹ lakhs, with the raw value and its unit kept on the record.',
  })

  const s1204 = find('S1204')
  issues.push({
    id: 'unit-crores',
    severity: 'warning',
    title: 'FY2022-23 accounts are reported in crores',
    filings: ['S1204'],
    field: 'unit · revenue · profit',
    raw: `unit "crores" · revenue ${s1204.revenue} · profit ${s1204.profit}`,
    cleaned: `revenue ${formatLakhsExact(lakhsOf(s1204.revenue, 'crores'))} · profit ${formatLakhsExact(lakhsOf(s1204.profit, 'crores'))}`,
    rule: 'Multiply by 100 to reach ₹ lakhs.',
  })

  const s1239 = find('S1239')
  const asFiledRow = year(asFiledSeries, '2023-24')
  const normalizedRow = year(series, '2023-24')
  const asFiledNext = year(asFiledSeries, '2024-25')
  const normalizedNext = year(series, '2024-25')
  const prevRow = year(series, '2022-23')

  issues.push({
    id: 'unit-relabel',
    severity: 'critical',
    title: 'FY2023-24 is labelled "lakhs" but the figures are crores',
    filings: ['S1239'],
    field: 'unit',
    raw: `unit "lakhs" · revenue ${s1239.revenue} · profit ${s1239.profit}`,
    cleaned: `read as crores → revenue ${formatLakhsExact(normalizedRow.revenueLakhs)} · profit ${formatLakhsExact(normalizedRow.profitLakhs)}`,
    rule: `Relabelled from "lakhs" to "crores" (approved assumption). As filed, FY2023-24 implies revenue of ${formatPct(asFiledRow.yoyRevenuePct)} against FY2022-23, then ${formatPct(asFiledNext.yoyRevenuePct)} the next year. Read as crores it is ${formatPct(normalizedRow.yoyRevenuePct)} then ${formatPct(normalizedNext.yoyRevenuePct)}, and the ${formatPctPlain(normalizedRow.marginPct)} net margin sits between ${formatPctPlain(prevRow.marginPct)} (FY2022-23) and ${formatPctPlain(normalizedNext.marginPct)} (FY2024-25). The raw values and the "lakhs" label are preserved on the record, and the charts carry a toggle back to the as-filed view.`,
    assumption: true,
  })

  /* --- duplicate and date format ---------------------------------------- */
  const duplicate = dropped[0]
  issues.push({
    id: 'duplicate-id',
    severity: 'warning',
    title: 'Filing S1081 appears twice — same figures, two date formats',
    filings: ['S1081'],
    field: 'id · filed',
    raw: `two records: filed "${duplicate?.filedRaw ?? '29/10/2019'}" and "${byId('S1081').filedRaw}", identical revenue ${nf(byId('S1081').revenue ?? 0)} and profit ${nf(byId('S1081').profit ?? 0)}`,
    cleaned: `one record kept, dated ${byId('S1081').filedISO}`,
    rule: 'De-duplicate on id. Where two copies differ only in date format, keep the ISO-encoded one.',
  })

  issues.push({
    id: 'date-format',
    severity: 'info',
    title: 'One date is written DD/MM/YYYY, the rest are ISO',
    filings: ['S1081'],
    field: 'filed',
    raw: `"${duplicate?.filedRaw ?? '29/10/2019'}"`,
    cleaned: `"${duplicate?.filedISO ?? '2019-10-29'}"`,
    rule: 'Parse DD/MM/YYYY to ISO 8601 once, at load. Every sort and every label in the timeline uses the parsed date.',
  })

  /* --- missing year ------------------------------------------------------ */
  const missingYears = series.filter((row) => !row.hasAccounts)
  issues.push({
    id: 'missing-year',
    severity: 'critical',
    title: 'No accounts filing for FY2020-21',
    filings: [],
    field: 'financial_year',
    raw: `no Accounts record carries financial_year "2020-21"`,
    cleaned: `year kept as a gap — nothing interpolated`,
    rule: `The chart line breaks at ${missingYears.map((row) => `FY${row.fy}`).join(', ')} and the following year's growth is measured against the year before the gap, with that baseline named on the tooltip.`,
  })

  /* --- restatement ------------------------------------------------------- */
  const s1166 = find('S1166')
  const s1171 = find('S1171')
  issues.push({
    id: 'restatement',
    severity: 'warning',
    title: 'FY2021-22 was filed twice, the second marked "Revised"',
    filings: ['S1166', 'S1171'],
    field: 'revenue · profit · note',
    raw: `S1166: revenue ${s1166.revenue}, profit ${s1166.profit} · S1171: revenue ${s1171.revenue}, profit ${s1171.profit} (note "${s1171.note}")`,
    cleaned: `series uses S1171 — revenue ${formatLakhsExact(year(series, '2021-22').revenueLakhs)}, profit ${formatLakhsExact(year(series, '2021-22').profitLakhs)}`,
    rule: 'Where a year has two Accounts filings, the latest filed date wins. The superseded original stays visible in the timeline and in this audit.',
  })

  /* --- chronology -------------------------------------------------------- */
  const s1190 = find('S1190')
  const s1102 = find('S1102')
  issues.push({
    id: 'loan-chronology',
    severity: 'warning',
    title: 'The loan is repaid before it is registered',
    filings: ['S1190', 'S1102'],
    field: 'filed',
    raw: `S1190 "Loan repaid" dated ${s1190.filed} · S1102 "Loan registered" dated ${s1102.filed} — same lender, same ${inr(s1190.amount_inr ?? 0)}`,
    cleaned: `both kept as filed; no loan-balance figure is derived`,
    rule: `A derived balance would run negative for ${nf(monthsBetween(s1190.filed, s1102.filed), 1)} months, so the pair is shown as an inconsistency rather than repaired.`,
  })

  issues.push({
    id: 'id-order',
    severity: 'info',
    title: 'Filing ids are not in date order',
    filings: ['S1190', 'S1266'],
    field: 'id',
    raw: `S1190 dated ${s1190.filed} sits after S1266 dated ${find('S1266').filed} by id`,
    cleaned: `timeline sorted by the parsed filed date`,
    rule: 'Treat id as an opaque key; never sort on it.',
  })

  /* --- missing financial_year on events ---------------------------------- */
  const nullFy = unique.filter((filing) => filing.financial_year === null)
  issues.push({
    id: 'null-financial-year',
    severity: 'info',
    title: 'financial_year is null on every non-accounts filing',
    filings: nullFy.map((filing) => filing.id),
    field: 'financial_year',
    raw: `null on ${nullFy.length} of ${unique.length} records`,
    cleaned: `FY derived from the filed date for grouping; the raw field stays null`,
    rule: 'Derive, do not overwrite: an event on 2 Dec 2020 belongs to FY2020-21, and the stored null is left untouched.',
  })

  /* --- late filing -------------------------------------------------------- */
  const lateRows = filed.filter((row) => row.late)
  const onTime = filed.filter((row) => !row.revised && !row.late).map((row) => row.filingLagMonths ?? 0)
  const revisedLag = filed.find((row) => row.revised)?.filingLagMonths
  issues.push({
    id: 'late-filing',
    severity: 'warning',
    title: 'FY2019-20 accounts were filed late',
    filings: ['S1129'],
    field: 'filed',
    raw: `filed ${find('S1129').filed} for a year ending 31 Mar 2020 — ${nf(lateRows[0]?.filingLagMonths ?? 0, 1)} months later`,
    cleaned: `flagged "late" on the timeline`,
    rule: `Lag is the filed date minus the FY end; anything over ${LATE_AFTER_MONTHS} months is flagged. The other ${onTime.length} unrevised filings land at ${nf(Math.min(...onTime), 1)}–${nf(Math.max(...onTime), 1)} months (the revised FY2021-22 at ${nf(revisedLag ?? 0, 1)}).`,
  })

  /* --- coverage gaps ------------------------------------------------------ */
  const returns = unique.filter((filing) => filing.form === 'Annual return')
  issues.push({
    id: 'annual-return-coverage',
    severity: 'info',
    title: 'Annual returns cover only 3 of the 9 years',
    filings: returns.map((filing) => filing.id),
    field: 'shareholders',
    raw: `shareholders recorded for ${returns.map((filing) => `FY${filing.financial_year} (${filing.shareholders})`).join(', ')} — no other year`,
    cleaned: `shown as ${returns.length} of ${series.length} years; no count is implied for the rest`,
    rule: 'Report coverage, never interpolate a shareholder count. The rise from 2 to 5 lines up with the Feb 2019 share allotment but is not stated in the file.',
  })

  /* --- units on events ----------------------------------------------------- */
  const noUnit = unique.filter((filing) => filing.form !== 'Accounts')
  issues.push({
    id: 'unit-missing-events',
    severity: 'info',
    title: 'Event filings carry no unit field',
    filings: noUnit.slice(0, 4).map((filing) => filing.id),
    field: 'unit',
    raw: `no "unit" key on ${noUnit.length} of ${unique.length} records`,
    cleaned: `*_inr fields read as rupees; no conversion applied`,
    rule: 'Only the Accounts revenue and profit carry a unit, and only they are converted. capital_inr, raised_inr and amount_inr are already rupees.',
  })

  /* --- share price ---------------------------------------------------------- */
  const s1077 = find('S1077')
  issues.push({
    id: 'implied-share-price',
    severity: 'info',
    title: 'The share allotment implies ₹300 a share — but no face value exists in the file',
    filings: ['S1077'],
    field: 'shares · raised_inr',
    raw: `${nf(s1077.shares ?? 0, 0)} shares for ${inr(s1077.raised_inr ?? 0)} raised, no face value recorded`,
    cleaned: `${inr((s1077.raised_inr ?? 0) / (s1077.shares ?? 1))} a share, labelled as implied`,
    rule: 'raised_inr ÷ shares is arithmetic, so it is shown as implied. No conclusion is drawn about share capital or premium.',
  })

  return issues
}

/** Every defect found in the file, with the fix applied. */
export const dataIssues: DataIssue[] = buildDataIssues()

/* ------------------------------------------------------------------------- */
/* Step 7 — headline cards and takeaways                                      */
/* ------------------------------------------------------------------------- */

export type Kpi = { label: string; value: string; note: string }

export function buildKpis(): Kpi[] {
  const series = buildSeries()
  const filed = series.filter((row) => row.hasAccounts)
  const first = filed[0]
  const last = filed[filed.length - 1]
  const years = last.fyStart - first.fyStart
  const multiple = (last.revenueLakhs ?? 0) / (first.revenueLakhs ?? 1)
  const cagr = (Math.pow(multiple, 1 / years) - 1) * 100
  const bestMargin = Math.max(...filed.map((row) => row.marginPct ?? -Infinity))
  const cumulativeProfit = filed.reduce((sum, row) => sum + (row.profitLakhs ?? 0), 0)

  return [
    {
      label: `Revenue · FY${last.fy}`,
      value: formatLakhs(last.revenueLakhs),
      note: `${formatLakhsExact(last.revenueLakhs)} in the latest accounts filing`,
    },
    {
      label: `Net profit · FY${last.fy}`,
      value: formatLakhs(last.profitLakhs),
      note: `${formatLakhsExact(last.profitLakhs)} — ${formatPctPlain(last.marginPct)} of revenue`,
    },
    {
      label: 'Revenue growth',
      value: formatPct(last.yoyRevenuePct),
      note: `FY${last.fy} against FY${last.yoyBaselineFy}`,
    },
    {
      label: 'Net margin',
      value: formatPctPlain(last.marginPct),
      note:
        Math.abs((last.marginPct ?? 0) - bestMargin) < 0.05
          ? `the best of the ${filed.length} filed years`
          : `the best was ${formatPctPlain(bestMargin)}`,
    },
    {
      label: 'Revenue CAGR',
      value: formatPct(cagr),
      note: `FY${first.fy} → FY${last.fy}, ${years} years`,
    },
    {
      label: `Profit · ${filed.length} filed years`,
      value: formatLakhs(cumulativeProfit),
      note: 'sum of the filed net profit lines, losses included',
    },
  ]
}

export function buildTakeaways(): string[] {
  const series = buildSeries()
  const filed = series.filter((row) => row.hasAccounts)
  const first = filed[0]
  const last = filed[filed.length - 1]
  const years = last.fyStart - first.fyStart
  const multiple = (last.revenueLakhs ?? 0) / (first.revenueLakhs ?? 1)
  const cagr = (Math.pow(multiple, 1 / years) - 1) * 100

  const lossYears = filed.filter((row) => (row.profitLakhs ?? 0) < 0)
  const deepest = lossYears.reduce((a, b) => ((a.profitLakhs ?? 0) < (b.profitLakhs ?? 0) ? a : b))
  const best = filed.reduce((a, b) => ((a.marginPct ?? -Infinity) > (b.marginPct ?? -Infinity) ? a : b))
  const missing = series.filter((row) => !row.hasAccounts)

  const lines: string[] = []

  lines.push(
    `Revenue has grown ${nf(multiple, 0)}× since the first accounts — from ${formatLakhs(first.revenueLakhs)} in FY${first.fy} to ${formatLakhs(last.revenueLakhs)} in FY${last.fy}, a ${nf(cagr, 1)}% compound annual growth rate.`,
  )

  lines.push(
    `${lossYears.length} of the ${filed.length} filed years ended in a loss; the deepest was FY${deepest.fy}, when revenue fell ${nf(Math.abs(deepest.yoyRevenuePct ?? 0), 1)}% and the company lost ${formatLakhs(Math.abs(deepest.profitLakhs ?? 0))}.`,
  )

  lines.push(
    `Net margin reached ${formatPctPlain(last.marginPct)} in FY${last.fy}, the best of the ${filed.length} filed years, against ${formatPctPlain(first.marginPct)} in FY${first.fy}.`,
  )

  if (missing.length > 0) {
    lines.push(
      `${missing.map((row) => `FY${row.fy}`).join(', ')} has no accounts filing at all, so the series skips it and the next year's growth is measured against the year before.`,
    )
  }

  lines.push(
    `The raw file needed ${dataIssues.length} repairs before any of this could be drawn — mixed units, a duplicate record, a restatement and a missing year among them. Each one is listed at the end of the page.`,
  )

  return lines
}

/* ------------------------------------------------------------------------- */
/* Company profile used by the header                                         */
/* ------------------------------------------------------------------------- */

export const COMPANY_PROFILE = (() => {
  const { unique } = dedupeFilings()
  const series = buildSeries()
  const filed = series.filter((row) => row.hasAccounts)
  const incorporation = unique.find((filing) => filing.form === 'Incorporation')

  return {
    incorporatedOn: incorporation?.filedISO ?? null,
    incorporatedLabel: incorporation ? formatDateLabel(incorporation.filedISO) : null,
    directorsAtIncorporation: incorporation?.directors ?? [],
    initialCapitalInr: incorporation?.capital_inr ?? null,
    rawRecordCount: data.filings.length,
    uniqueFilings: unique.length,
    accountsYears: filed.length,
    fyFirst: series[0]?.fy ?? null,
    fyLast: series[series.length - 1]?.fy ?? null,
    missingYears: series.filter((row) => !row.hasAccounts).map((row) => row.fy),
  }
})()
