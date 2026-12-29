filings.json
filings.json
JSON
You are helping me build the FileSure "A company's story" take-home web application using React, Vite, Tailwind CSS, and Recharts.

I have placed the sample filings JSON file in this workspace (e.g., src/data/ or project root). Follow this exact 2-phase workflow:

PHASE 1: Audit the Data First (DO NOT write UI code yet)
Read the entire sample filings JSON file carefully.
Perform a thorough data quality audit and print a clear report of:
The overall schema and key fields present.
Every hidden data issue you find (e.g., inconsistent units like raw numbers vs. lakhs vs. crores, missing/null years or fields, duplicate entries, mismatched totals/subtotals, sign inversions, weird date formats, string-typed numbers, or typos).
The exact cleaning/normalization rule you recommend for each issue, and any assumptions needed.
Pause and wait for my confirmation after showing the audit report (or proceed to Phase 2 if I tell you to).
PHASE 2: Build the Modular Web App (Once Confirmed)
Build a clean, responsive, single-page application that is easy to customize visually later:

Architecture & Clean Data Layer
Separate all data logic into src/data/parseFilings.ts (or .js): raw JSON stays untouched; export normalized data, computed metrics (margins, YoY growth), and a structured dataIssues array documenting every issue found and the fix applied.
Keep UI components modular inside src/components/:
Header.jsx (Company name, snapshot metadata, key headline takeaways)
KpiCards.jsx (Top-level revenue, profit, growth, and margin cards)
FinancialCharts.jsx (Interactive Recharts visualizations: revenue vs. profit trend, margins/growth if data supports it, clear tooltips with exact normalized units)
YearTimeline.jsx (Year-by-year story & key filing events in chronological order)
DataAuditSection.jsx (Collapsible or clean card-based section showing each hidden data issue found, the raw value vs. cleaned value, and how it was handled)
Use Tailwind CSS design tokens / clean utility classes in a light, editorial financial-report theme so we can easily swap colors, fonts, spacing, and layout in a later pass.
Quality Requirements
Every single figure on the page must come directly from the normalized JSON (never hardcode or invent numbers).
Fully responsive (desktop & mobile) and deploy-ready for Vercel (public, no login/auth required).
Include a clear README.md summarizing the app, data issues discovered, and local run instructions.
Show less
10:40 AM


I'll start by reading the filings file in full.


Ran code · Managed files
Phase 1 — Data quality audit of filings.json
File: Tarangini Packaging Private Limited — 19 filing records. The file itself carries a disclaimer: "This company and every figure are made up." That has to be surfaced in the UI, not buried.

1. Schema



Level	Field	Notes
root	note, company, filings[]	no currency/locale metadata, no schema version
filing	id, form, filed, financial_year	always present; financial_year is null on all 5 event filings
Accounts	unit, revenue, profit	unit varies per record — the core problem
Annual return	shareholders	numeric
Incorporation	directors[], capital_inr	array of 2 names, ₹1,00,000
Share allotment	shares, raised_inr	15,000 shares / ₹45,00,000
Loan	lender, amount_inr	lender is a placeholder string ("Sample Bank")
Director events	name	single string
one record	note	"Revised" on S1171
7 distinct form values: Accounts (10 rows), Annual return (3), and one each of Incorporation, Share allotment, Loan registered, Loan repaid, Director left, Director joined.

2. Issues found
A. Mixed units across Accounts filings (the big one). Four different situations in one series:

FY2016-17 (S1014) is in rupees — 1,840,000 → 18.4 lakhs; −310,000 → −3.1 lakhs.
FY2017-18 through FY2021-22, FY2024-25 are in lakhs.
FY2022-23 (S1204) is in crores — 6.38 → 638 lakhs; 0.54 → 54 lakhs.
FY2023-24 (S1239) is labelled "lakhs" but the numbers are crores. Revenue 8.91 and profit 0.77 cannot be lakhs: that would mean a 98.6% collapse in one year followed by a 12,523% rebound the next (8.91 → 1,124.6). Read as crores (891 and 77), the path is smooth (638 → 891 → 1,124.6) and the margin holds at 8.6%, in line with 8.5% and 9.1% either side. This is the one issue that is a judgement call, not a mechanical fix.
Rule: convert every Accounts row to ₹ lakhs as the canonical unit (rupees ÷ 100,000, crores × 100), keep the raw value and the raw unit alongside the normalized figure, and store the S1239 correction as an explicit override with its evidence, flagged as "unit relabelled, assumption". Also render the override visibly in the audit section.

B. Duplicate filing, in two date formats. S1081 appears twice: once with filed: "29/10/2019" (DD/MM/YYYY) and once with "2019-10-29" (ISO). Same id, same FY, same figures — one filing captured twice. Rule: parse DD/MM/YYYY → ISO, dedupe on id, keep the ISO-dated record (deterministic tie-break), log the dropped copy.

C. Date format inconsistency. All dates ISO except the duplicate above. Rule: normalize every filed to ISO YYYY-MM-DD; treat slash dates as DD/MM/YYYY (unambiguous here since 29 > 12). Dates drive the timeline ordering, so parse once in the data layer.

D. Missing financial year — FY2020-21 has no Accounts filing at all. The series jumps 2019-20 → 2021-22. There is no null row, no placeholder: the year simply isn't there. Rule: do not interpolate. Build the chart from a gap-aware series, break the YoY growth line at 2020-21, and compute 2021-22 growth against 2019-20 with the comparison labelled ("vs FY2019-20, 2-year change"). Flag it as an issue row.

E. Duplicate FY with a restatement — FY2021-22. S1166 (filed 2022-10-27) says revenue 402.9 / profit 31.5; S1171 (filed 2022-12-15, note: "Revised") says 412.9 / 29.8. Both are genuine filings, not a duplicate. Rule: keep both in the raw event list; use the latest-filed version for the canonical series (412.9 / 29.8 — revenue restated +10.0 lakhs, profit −1.7 lakhs); show the superseded original in the audit section.

F. Loan repaid before the loan was registered. S1190 "Loan repaid" is dated 2019-06-30, S1102 "Loan registered" is dated 2020-01-20 — same lender, same ₹1,20,00,000. Chronology is inverted. Rule: don't silently reorder. Keep both dates as filed, surface the contradiction as a flagged issue, and suppress any "loan outstanding" derived metric (it would be negative for 6.5 months).

G. id order is not chronological. S1190 (2019-06-30) sorts after S1266 (2025-10-30) by id. Sorting the timeline by id would scramble it. Rule: sort all events by parsed filed date; treat id as an opaque key.

H. financial_year: null on all 5 non-Accounts event filings. Expected — they're dated events, not period filings — but it means any FY-based grouping drops them. Rule: for event filings derive the FY label from filed (an event on 2020-12-02 belongs to FY2020-21) as a separate derivedFY field, keeping financial_year: null intact. Never overwrite the raw field.

I. Late filing. FY2019-20 accounts were filed 2021-01-12 — about 14 months after year-end, against the ~7–9 month pattern of every other year. Rule: compute filingLagMonths from FY end to filed; flag anything over 12 months as "late" in the audit section and in the timeline note.

J. Coverage gaps in annual returns and shareholder counts. Annual returns exist only for 2016-17, 2017-18 and 2022-23 (shareholders 2 → 2 → 5); 2018-19 through 2021-22 and 2023-24/24-25 have none. The jump 2 → 5 lines up with the Feb-2019 share allotment but can't be confirmed from the data. Rule: state coverage as "3 of 9 years", no interpolation, no implied count for the missing years.

K. Missing unit on event filings. Fine by design (no money fields except *_inr, which are explicit). Rule: *_inr fields are always rupees and are never unit-converted; convert only Accounts revenue/profit.

L. Minor observations, not errors. ₹1,00,000 incorporation capital vs 15,000 shares allotted for ₹45,00,000 implies ₹300/share — no face-value field exists, so nothing is derived from it. "Sample Bank" is a placeholder lender. directors is a 2-item array on one record and never elsewhere (director changes are separate events) — the data layer must reconcile: Meera Joshi + Arvind Rao at incorporation, Arvind Rao exits 2020-12-02, Farah Khan joins the same day, so the board is Meera Joshi + Farah Khan thereafter (assumption stated, not fact).

3. Normalized series this produces (₹ lakhs, latest-filed version per year)



FY	Revenue	Profit	Margin	YoY revenue
2016-17	18.4	−3.1	−16.8%	—
2017-18	96.4	4.1	4.3%	+424.0%
2018-19	214.7	18.2	8.5%	+122.7%
2019-20	198.3	−22.6	−11.4%	−7.6%
2020-21	no filing	—	—	—
2021-22	412.9	29.8	7.2%	+108.2% vs 2019-20
2022-23	638.0	54.0	8.5%	+54.5%
2023-24	891.0	77.0	8.6%	+39.7%
2024-25	1,124.6	102.3	9.1%	+26.2%
Every figure here is arithmetic on the file, not on the raw numbers as typed: 8 issues are mechanical fixes (A partly, B–K) and one is an assumption I'd like you to sign off on — the FY2023-24 unit relabel.

The one decision I need from you
For S1239 (FY2023-24), the file says unit: "lakhs" with revenue 8.91 / profit 0.77. I read that as a mislabelled crore figure (→ 891 / 77 lakhs) on the strength of the neighbouring years and the stable 8.6% margin. Options:

Relabel to crores (my recommendation) — smooth series, flagged as an assumption in the UI.
Keep as lakhs as filed — truthful to the file, but the chart shows a near-total collapse and a rebound, and every growth metric for two years is distorted.
Exclude FY2023-24 from the charts and only list it in the audit section.
Reply with your pick (plus anything you want changed in the rules above), and I'll go straight to Phase 2: the Vite + React + Tailwind + Recharts app with src/data/parseFilings.ts, the five modular components, the audit section, and the README.


Sources · 1





Go with Option 1: relabel S1239 (FY2023-24) from "lakhs" to "crores" (891.0 lakhs revenue / 77.0 lakhs profit), explicitly flagged as an assumption with the evidence (8.6% margin matching neighbouring years) and the raw values preserved alongside it.

Everything else in rules A–L is approved as written. Also make sure:

The root disclaimer ("This company and every figure are made up.") is surfaced prominently at the top of the UI, not buried.
In the FinancialCharts component, include a subtle toggle to view FY2023-24 as "Normalized (recommended)" vs "As filed (uncorrected)" so reviewers can visually see why the relabel assumption was made.
Keep the UI clean, light, editorial financial-report themed, and modular inside src/components/ so we can easily tweak the design afterward.
Proceed to Phase 2: build the Vite + React + Tailwind + Recharts app with src/data/parseFilings.ts, the modular components, the data audit section, and the README.

Show less
10:41 AM



Ran code · Used skill
Data layer approved. Let me set up the project.


Ran code · Managed files · Updated plan
Now installing dependencies and building.


Ran code · Managed files · Updated plan · Used 10 tools
The app is built and verified: filesure-company-story.zip (project, no node_modules) plus README.md are in the output folder.

Two corrections to my Phase 1 audit, after computing the exact figures in code

The FY2019-20 accounts were filed 9.4 months after year-end, not ~14. Still the slowest in the file (the other unrevised years land at 6.9–7.0 months), so the "late filing" flag stands, at 9.4.
financial_year: null appears on 6 of the 18 de-duplicated records (S1001, S1077, S1102, S1130, S1131, S1190), not 5. The page counts it from the data.
What's in the app

src/data/parseFilings.ts — the whole data layer: buildSeries({ applyUnitOverride }), buildTimeline(), buildDataIssues() → dataIssues, buildKpis(), buildTakeaways(), COMPANY_PROFILE. Raw JSON untouched; canonical unit ₹ lakhs, with the as-filed value and unit kept on every record.
src/data/format.ts — ₹ L / Cr, Indian digit grouping, signed percentages, dates.
Five components in src/components/ plus src/index.css (all colour/type tokens in one :root block) and tailwind.config.js mapped onto them.
S1239 handled as approved: relabelled to crores, raw values preserved, audit card badged "Assumption — flagged for review", and the chart toggle Normalized (recommended) / As filed (uncorrected) shows the −98.6% / +12,521.8% contrast.
Disclaimer banner is the first thing on the page, above the company name.
Checked

npm run build passes; a clean unzip of the delivered zip, fresh npm install and build also passes.
Data layer run under node: 9 rows (FY2020-21 as a gap), margins/growth match the Phase 1 table, 14 issues, 18 timeline events grouped by the year each filing belongs to.
Headless Chromium at 1280×900 and 360×800: no console errors, no horizontal overflow (scrollWidth = 360), 3 charts render, the toggle switches series, the tooltip shows exact ₹ L values, the audit collapses and re-expands.
Fixed during the pass: timeline events were grouped by filing-date FY instead of the year they report (FY2016-17 was showing the FY2017-18 filings); last x-axis tick clipped; mobile tick labels overlapping (now thinned on narrow screens); a dual-axis version of the revenue/profit chart was dropped because the two zeros did not align — one shared scale instead.
Not checked

No real Vercel deploy was run here (config is the standard Vite one); no Safari/Firefox rendering pass, Chromium only.
Recharts adds ~600 kB pre-gzip to the bundle — a build warning, not an error.

filesure-company-story.zip
filesure-company-story.zip
ZIP · 54.1 kB


README.md
README.md
Markdown · 7.8 kB