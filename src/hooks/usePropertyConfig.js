import { useState, useEffect } from 'react'

const DEFAULT_CONFIG = {
  name: 'Sonos Controller',
  subtitle: 'Sound System',
  established: '',
  logo: '',
  favicon: '',
  theme: {},
}

export function usePropertyConfig() {
  const [config, setConfig] = useState(DEFAULT_CONFIG)

  useEffect(() => {
    fetch('/api/property-config')
      .then(res => res.ok ? res.json() : DEFAULT_CONFIG)
      .then(data => {
        setConfig({ ...DEFAULT_CONFIG, ...data })
        applyTheme(data.theme)
        if (data.favicon) {
          const link = document.querySelector("link[rel='icon']")
          if (link) link.href = data.favicon
        }
        if (data.name) {
          document.title = data.name
        }
      })
      .catch(() => {})
  }, [])

  return config
}

function applyTheme(theme) {
  if (!theme) return
  const root = document.documentElement
  const map = {
    accentPrimary: '--accent-primary',
    accentSecondary: '--accent-secondary',
    bgPrimary: '--bg-primary',
    bgSecondary: '--bg-secondary',
    bgCard: '--bg-card',
    bgElevated: '--bg-elevated',
    headerBg: '--header-bg',
    navBg: '--nav-bg',
  }
  for (const [key, cssVar] of Object.entries(map)) {
    if (theme[key]) root.style.setProperty(cssVar, theme[key])
  }
  if (theme.accentPrimary) {
    const hex = theme.accentPrimary
    const r = parseInt(hex.slice(1, 3), 16)
    const g = parseInt(hex.slice(3, 5), 16)
    const b = parseInt(hex.slice(5, 7), 16)
    root.style.setProperty('--accent-glow', `rgba(${r}, ${g}, ${b}, 0.08)`)
    root.style.setProperty('--accent-glow-strong', `rgba(${r}, ${g}, ${b}, 0.18)`)
    root.style.setProperty('--border-accent', `rgba(${r}, ${g}, ${b}, 0.3)`)
  }
}
