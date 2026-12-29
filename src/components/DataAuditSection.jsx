import { useState } from 'react'
import { COMPANY, dataIssues } from '../data/parseFilings'

const TONE = {
  critical: 'border-danger/30 bg-danger-soft text-danger',
  warning: 'border-warn/30 bg-warn-soft text-warn',
  info: 'audit-badge-info',
}

const LABEL = {
  critical: 'Critical',
  warning: 'Warning',
  info: 'Note',
}

const ISSUE_FLOAT_TIMINGS = [
  { delay: '-0.4s', duration: '5.8s' },
  { delay: '-2.3s', duration: '6.5s' },
  { delay: '-1.2s', duration: '6.1s' },
  { delay: '-3.6s', duration: '6.8s' },
  { delay: '-0.8s', duration: '5.6s' },
  { delay: '-2.9s', duration: '6.4s' },
]

export default function DataAuditSection() {
  const [open, setOpen] = useState(true)

  const counts = dataIssues.reduce((acc, issue) => {
    acc[issue.severity] = (acc[issue.severity] || 0) + 1
    return acc
  }, {})

  return (
    <section aria-labelledby="audit-heading" className="scroll-mt-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Data audit</p>
          <h2 id="audit-heading" className="section-title mt-1">
            What the file got wrong, and the fix
          </h2>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">
            {dataIssues.length} issues were found across the {COMPANY.rawRecordCount} raw records.
            Each one below shows the value as filed, the value after cleaning, and the rule that
            produced it.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls="audit-list"
          className="audit-toggle"
        >
          {open ? 'Hide the issues' : `Show all ${dataIssues.length} issues`}
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {['critical', 'warning', 'info'].map((severity) => (
          <span
            key={severity}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium ${TONE[severity]}`}
          >
            {LABEL[severity]}
            <span className="num">{counts[severity] || 0}</span>
          </span>
        ))}
      </div>

      {open && (
        <div id="audit-list" className="mt-6 grid gap-4 md:grid-cols-2">
          {dataIssues.map((issue, index) => {
            const timing = ISSUE_FLOAT_TIMINGS[index % ISSUE_FLOAT_TIMINGS.length]
            return (
            <article
              key={issue.id}
              style={{
                '--issue-float-delay': timing.delay,
                '--issue-float-duration': timing.duration,
              }}
              className="card issue-card-float relative flex flex-col p-4 sm:p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="font-display text-lg leading-snug">{issue.title}</h3>
                  <p className="eyebrow mt-1.5">
                    {issue.filings.length > 0 ? issue.filings.join(' · ') : 'file-wide'} · {issue.field}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${TONE[issue.severity]}`}
                >
                  {LABEL[issue.severity]}
                </span>
              </div>

              <dl className="mt-4 grid gap-2 sm:grid-cols-2">
                <div className="rounded-lg border border-line bg-paper px-3 py-2">
                  <dt className="eyebrow">As filed</dt>
                  <dd className="mt-1 break-words text-[13px] leading-snug num">{issue.raw}</dd>
                </div>
                <div className="rounded-lg border border-accent/20 bg-accent-soft px-3 py-2">
                  <dt className="eyebrow">After cleaning</dt>
                  <dd className="mt-1 break-words text-[13px] leading-snug num">{issue.cleaned}</dd>
                </div>
              </dl>

              <p className="mt-4 text-[13px] leading-relaxed text-muted">
                <span className="font-semibold text-ink">Rule applied. </span>
                {issue.rule}
              </p>

              {issue.assumption && (
                <p className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full border border-warn/30 bg-warn-soft px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-warn">
                  Assumption — flagged for review
                </p>
              )}
            </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
