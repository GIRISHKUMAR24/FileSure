import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import Header from './components/Header.jsx'
import KpiCards from './components/KpiCards.jsx'
import FinancialCharts from './components/FinancialCharts.jsx'
import YearTimeline from './components/YearTimeline.jsx'
import DataAuditSection from './components/DataAuditSection.jsx'
import { BUILD } from './buildInfo.js'
import { applyTheme, getInitialTheme } from './themes.js'

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  const handleToggleTheme = useCallback(
    (event) => {
      const next = theme === 'dark' ? 'light' : 'dark'
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

      if (typeof document.startViewTransition !== 'function' || prefersReduced) {
        applyTheme(next)
        setTheme(next)
        return
      }

      const button = event?.currentTarget
      const rect = button?.getBoundingClientRect()
      const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 32
      const y = rect ? rect.top + rect.height / 2 : 32
      const endRadius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      )

      const transition = document.startViewTransition(() => {
        applyTheme(next)
        flushSync(() => {
          setTheme(next)
        })
      })

      transition.ready
        .then(() => {
          document.documentElement.animate(
            {
              clipPath: [
                `circle(0px at ${x}px ${y}px)`,
                `circle(${endRadius}px at ${x}px ${y}px)`,
              ],
            },
            {
              duration: 500,
              easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
              pseudoElement: '::view-transition-new(root)',
            },
          )
        })
        .catch(() => {
          // Safely ignore aborted transitions (e.g., rapid double-clicks)
        })
    },
    [theme],
  )

  return (
    <div className="min-h-screen">
      <Header theme={theme} onToggleTheme={handleToggleTheme} />
      <main className="shell space-y-16 pb-10 sm:space-y-20">
        <KpiCards />
        <FinancialCharts theme={theme} />
        <YearTimeline />
        <DataAuditSection />
      </main>
      <footer className="shell border-t border-line py-8 text-xs leading-relaxed text-muted">
        <p>
          Tarangini Packaging Private Limited is a sample company; the filings file is illustrative
          data. Every figure on this page is derived from that file at load time — see{' '}
          <span className="font-mono">src/data/parseFilings.ts</span>.
        </p>
        <p className="mt-1">
          Build {BUILD.version} · {BUILD.built}
        </p>
      </footer>
    </div>
  )
}
