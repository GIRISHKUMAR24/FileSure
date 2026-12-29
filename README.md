# FileSure — "A company's story"

A single-page read of a company's filings: **Tarangini Packaging Private Limited**, built from the
sample `filings.json` in `src/data/`. React + Vite + Tailwind CSS + Recharts.

> **The company and every figure in it are made up.** The disclaimer from the source file is shown
> at the top of the page, not in a footnote.

---

## Run it locally

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build in dist/
npm run preview    # serve the build
```

Node 18+ required. No environment variables, no API keys, no backend.

## Deploy to Vercel

Import the repository and accept the defaults — Vercel detects Vite (`npm run build` → `dist`). A
minimal `vercel.json` is included. The site is static, public and needs no login.

---

## What is on the page

| Section | Component | What it does |
|---|---|---|
| Header | `src/components/Header.jsx` | Company name, snapshot metadata, the data disclaimer, and the headline takeaways |
| KPI cards | `src/components/KpiCards.jsx` | Latest revenue, profit, growth, margin, 8-year CAGR and cumulative profit |
| Charts | `src/components/FinancialCharts.jsx` | Revenue vs profit, net margin, YoY revenue growth — with the normalized / as-filed toggle |
| Timeline | `src/components/YearTimeline.jsx` | Every filing, in its financial year, in date order |
| Data audit | `src/components/DataAuditSection.jsx` | Each defect found: raw value, cleaned value, rule applied |

Every number is computed from the JSON at load time. Nothing is hardcoded.

### The FY2023-24 toggle

The charts carry a segmented control:

- **Normalized (recommended)** — the series the page uses, with FY2023-24 read as crores.
- **As filed (uncorrected)** — FY2023-24 exactly as the file gives it (revenue 8.91, profit 0.77,
  unit "lakhs"), which produces a −98.6% revenue move followed by a +12,521.8% one.

That contrast is the evidence for the relabel; it is the only judgement call in the whole cleaning
pass, and it is flagged as an assumption in the audit section.

---

## Project structure

```
src/
  data/
    filings.json        the raw file — never edited
    parseFilings.ts     all data logic: normalisation, series, timeline, issues, KPIs
    format.ts           number and date formatting (₹ lakhs / crores, Indian digit grouping)
  components/
    Header.jsx
    KpiCards.jsx
    FinancialCharts.jsx
    YearTimeline.jsx
    DataAuditSection.jsx
  App.jsx               layout shell
  index.css             design tokens + a few component classes
  buildInfo.js          build stamp shown in the footer
tailwind.config.js      palette mapped onto the CSS variables
```

### The data layer (`src/data/parseFilings.ts`)

| Export | Returns |
|---|---|
| `buildSeries({ applyUnitOverride })` | One row per financial year, gaps included: `revenueLakhs`, `profitLakhs`, `marginPct`, `yoyRevenuePct`, `yoyBaselineFy`, filing lag, plus the raw value and unit as filed |
| `buildTimeline()` | Every unique filing as a dated event, grouped by financial year |
| `dataIssues` | The 14 issues found, each with raw value, cleaned value, rule and severity |
| `buildKpis()` / `buildTakeaways()` | The card figures and the headline sentences |
| `COMPANY`, `COMPANY_PROFILE` | Name, disclaimer, incorporation date, coverage counts |

**Canonical unit: ₹ lakhs.** `revenueLakhs` / `profitLakhs` always hold that unit; the raw value and
its original unit stay on the record beside it. Only the Accounts `revenue` and `profit` fields are
converted — `capital_inr`, `raised_inr` and `amount_inr` are already rupees.

Rules applied, in order: parse dates to ISO → de-duplicate on `id` → convert units → pick the
latest filing where a year was filed twice → fill the year range with gaps → compute margin and
growth against the previous *filed* year.

---

## Data issues found

14 issues across 19 raw records (18 after de-duplication). Full text, with the raw and cleaned
values, is in the Data audit section of the page and in `dataIssues`.

| # | Issue | Severity | Fix |
|---|---|---|---|
| 1 | FY2016-17 accounts reported in **rupees** | Warning | Divide by 100,000 → ₹ lakhs |
| 2 | FY2022-23 accounts reported in **crores** | Warning | Multiply by 100 → ₹ lakhs |
| 3 | FY2023-24 labelled **"lakhs"** but the figures are crores | Critical | Relabel to crores — **assumption** |
| 4 | Filing `S1081` appears **twice**, same figures, two date formats | Warning | De-duplicate on `id`, keep the ISO copy |
| 5 | One date written `29/10/2019` (DD/MM/YYYY), the rest ISO | Note | Parse to ISO at load |
| 6 | **No accounts filing for FY2020-21** | Critical | Keep the gap, no interpolation, name the baseline |
| 7 | FY2021-22 filed twice, the second marked **"Revised"** | Warning | Latest filed date wins; original stays visible |
| 8 | **Loan repaid 6.7 months before it was registered** | Warning | Both kept as filed; no loan balance derived |
| 9 | Filing ids are **not in date order** | Note | Sort the timeline by parsed date, never by id |
| 10 | `financial_year` is **null on 6 of 18** records | Note | Derive the FY from the filed date for grouping; leave the field null |
| 11 | FY2019-20 accounts filed **9.4 months** after year-end | Warning | Flag anything over 8 months (others: 6.9–7.0) |
| 12 | Annual returns cover only **3 of 9** years | Note | Report coverage, never interpolate |
| 13 | Event filings carry **no `unit`** field | Note | `*_inr` fields read as rupees, no conversion |
| 14 | Share allotment **implies ₹300 a share**, no face value in the file | Note | Shown as implied, no conclusion drawn |

### The one assumption

`S1239` (FY2023-24) carries `"unit": "lakhs"` with revenue `8.91` and profit `0.77`.

- As filed, that is a −98.6% revenue fall in FY2023-24 and a +12,521.8% rebound in FY2024-25.
- Read as crores (891.0 / 77.0 lakhs), growth is +39.7% then +26.2%, and the 8.6% net margin sits
  between FY2022-23 (8.5%) and FY2024-25 (9.1%).

Approved reading: **relabel to crores**. The raw values and the "lakhs" label are preserved on the
record, the audit card is flagged "Assumption — flagged for review", and the chart toggle shows the
as-filed version on demand.

---

## Restyling

All colour and type tokens live in one block at the top of `src/index.css`:

```css
:root {
  --c-paper: 250 248 243;   /* page background   */
  --c-surface: 255 255 255; /* cards             */
  --c-ink: 28 27 24;        /* body text         */
  --c-muted: 108 105 97;    /* secondary text    */
  --c-line: 227 222 212;    /* borders           */
  --c-accent: 15 92 71;     /* accent, brand     */
  --chart-revenue: #0f5c47;
  --chart-profit: #b45309;
  --chart-margin: #2f5d8a;
  --chart-growth: #6d4e9c;
  --font-display: ...;      /* headings          */
  --font-sans: ...;         /* body              */
}
```

`tailwind.config.js` maps its palette onto those variables, and the Recharts series read the
`--chart-*` variables directly, so swapping the block re-themes the page and the charts together.
Layout is plain Tailwind utility classes in each component; the shared shells are `.shell`, `.card`,
`.eyebrow`, `.num`, `.section-title` and `.segmented` in `src/index.css`.

---

## Notes and limits

- The series is annual only; the file has no quarterly or monthly data.
- FY2020-21 has no accounts filing, so the revenue series has a real gap. Growth for FY2021-22 is
  measured against FY2019-20 and labelled that way everywhere it appears.
- The loan registration / repayment pair is contradictory in the source file; no loan balance is
  derived from it.
- Shareholder counts are only known for three years and are shown as such.
- The bundle is ~600 kB before gzip (Recharts is most of it). Fine for a single page; split it if
  the page grows.
