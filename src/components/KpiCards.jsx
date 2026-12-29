import { buildKpis } from '../data/parseFilings'

const kpis = buildKpis()

export default function KpiCards() {
  return (
    <section aria-labelledby="kpi-heading" className="scroll-mt-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">At a glance</p>
          <h2 id="kpi-heading" className="section-title mt-1">
            The latest year, in six figures
          </h2>
        </div>
        <p className="text-xs text-muted">All money in ₹ lakhs unless marked Cr</p>
      </div>

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="card p-4 sm:p-5">
            <dt className="eyebrow">{kpi.label}</dt>
            <dd className="mt-2 font-display text-2xl leading-none sm:text-[28px] num">{kpi.value}</dd>
            <dd className="mt-2 text-[13px] leading-snug text-muted">{kpi.note}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
