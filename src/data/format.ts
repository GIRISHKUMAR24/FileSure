/**
 * format.ts — number and date formatting shared by the data layer and the UI.
 * Nothing here computes a business figure; it only renders one.
 */

const MINUS = '\u2212' // typographic minus, not a hyphen

/** Plain number with Indian digit grouping: 1124.6 → "1,124.6" */
export function nf(value: number, digits = 1): string {
  return value
    .toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
    .replace('-', MINUS)
}

/** Rupee amount in full rupees: 100000 → "₹1,00,000" */
export function inr(value: number): string {
  return `₹${Math.round(value).toLocaleString('en-IN')}`
}

/**
 * ₹ lakhs → compact Indian money label.
 * 18.4 → "₹18.4 L"   ·   1124.6 → "₹11.25 Cr"   ·   -22.6 → "−₹22.6 L"
 */
export function formatLakhs(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const sign = value < 0 ? MINUS : ''
  const abs = Math.abs(value)
  if (abs >= 100) return `${sign}₹${nf(abs / 100, 2)} Cr`
  return `${sign}₹${nf(abs, 1)} L`
}

/** ₹ lakhs, always in lakhs — the exact normalised unit, e.g. "₹1,124.6 L" */
export function formatLakhsExact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const sign = value < 0 ? MINUS : ''
  return `${sign}₹${nf(Math.abs(value), 1)} L`
}

/** Signed percentage: 26.2 → "+26.2%", -7.6 → "−7.6%" */
export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  const sign = value < 0 ? MINUS : '+'
  return `${sign}${nf(Math.abs(value), digits)}%`
}

/** Unsigned percentage, for levels like a margin: 9.1 → "9.1%" */
export function formatPctPlain(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—'
  return `${value < 0 ? MINUS : ''}${nf(Math.abs(value), digits)}%`
}

/** ISO date → "11 Jul 2016" */
export function formatDateLabel(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
}
