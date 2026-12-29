/**
 * themes.js — Light / Dark theme definitions, localStorage persistence,
 * and theme-reactive Recharts series colors.
 */

export const THEME_STORAGE_KEY = 'filesure-theme'

const LEGACY_MAP = {
  classic: 'light',
}

export function getInitialTheme() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
    const normalized = LEGACY_MAP[saved] ?? saved
    if (normalized === 'light' || normalized === 'dark') return normalized
  } catch {
    // Ignore storage access errors in restricted contexts
  }
  return 'light'
}

export function applyTheme(themeId) {
  const valid = themeId === 'dark' ? 'dark' : 'light'
  if (valid === 'dark') {
    document.documentElement.setAttribute('data-theme', 'dark')
  } else {
    document.documentElement.removeAttribute('data-theme')
  }
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, valid)
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export const THEME_CHARTS = {
  light: {
    revenue: '#111111',
    profit: '#4a6b5d',
    margin: '#3b586e',
    growth: '#6a526e',
    warn: '#b45309',
    grid: '#e2dacb',
    axis: '#5c564e',
    cursorFill: 'rgba(17,17,17,0.05)',
    surface: '#faf7f2',
    showAnomalyOverlay: true,
  },
  dark: {
    revenue: '#f5f0e6',
    profit: '#86a898',
    margin: '#c8b9a6',
    growth: '#a894b8',
    warn: '#f59e0b',
    grid: '#21201d',
    axis: '#9e9384',
    cursorFill: 'rgba(245,240,230,0.07)',
    surface: '#0d0d0d',
    showAnomalyOverlay: true,
  },
}
