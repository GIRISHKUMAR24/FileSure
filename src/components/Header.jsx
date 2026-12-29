import { COMPANY, COMPANY_PROFILE, buildTakeaways } from '../data/parseFilings'

const takeaways = buildTakeaways()

function SunIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.9" />
      <path
        d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20.35 14.35A8.5 8.5 0 0 1 9.65 3.65a7 7 0 1 0 10.7 10.7Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export default function Header({ theme = 'light', onToggleTheme }) {
  const profile = COMPANY_PROFILE
  const isDark = theme === 'dark'
  const actionLabel = isDark ? 'Switch to light mode' : 'Switch to dark mode'

  return (
    <header className="shell pb-14 pt-6 sm:pb-16 sm:pt-10">
      <div className="mb-4 flex justify-end">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={actionLabel}
          aria-pressed={isDark}
          title={actionLabel}
          className="theme-icon-toggle"
        >
          {isDark ? <MoonIcon /> : <SunIcon />}
        </button>
      </div>

      {/* The file's own disclaimer — first thing on the page, not a footnote. */}
      <div role="note" className="disclaimer-banner">
        <span aria-hidden="true" className="disclaimer-badge">
          !
        </span>
        <p className="text-sm leading-relaxed">
          <span className="font-semibold">Sample data — not a real company.</span>{' '}
          {COMPANY.disclaimer} Every figure on this page is read from that sample file and nothing else.
        </p>
      </div>

      <div className="max-w-3xl">
        <p className="eyebrow">A company&rsquo;s story · filings read</p>
        <h1 className="mt-3 font-display text-4xl leading-[1.1] sm:text-5xl">{COMPANY.name}</h1>
        <p className="mt-4 text-[15px] leading-relaxed text-muted">
          Incorporated {profile.incorporatedLabel} with {profile.directorsAtIncorporation.length}{' '}
          directors · {profile.uniqueFilings} unique filings from {profile.rawRecordCount} raw records ·{' '}
          {profile.accountsYears} years of accounts · FY{profile.fyFirst} to FY{profile.fyLast}
        </p>
      </div>

      <div className="mt-10 border-t border-line pt-8">
        <p className="eyebrow">What the filings say</p>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2">
          {takeaways.map((line) => (
            <li key={line} className="border-l-2 border-accent/25 pl-4 text-[15px] leading-relaxed">
              {line}
            </li>
          ))}
        </ul>
      </div>
    </header>
  )
}
