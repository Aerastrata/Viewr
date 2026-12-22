'use client'

import { useEffect, useState } from 'react'
import { Check, Monitor, Moon, Sun } from 'lucide-react'

type Theme = 'system' | 'dark' | 'light'

const THEME_KEY = 'viewr:theme'

const OPTIONS: { value: Theme; label: string; icon: typeof Sun; hint: string }[] = [
  { value: 'system', label: 'Use device theme', icon: Monitor, hint: 'Follow your system light/dark setting.' },
  { value: 'dark', label: 'Dark', icon: Moon, hint: 'Always use the dark theme.' },
  { value: 'light', label: 'Light', icon: Sun, hint: 'Always use the light theme.' },
]

// Resolve + apply a theme to <html> by toggling the .dark / .light classes that
// globals.css keys off. Kept in sync with the bootstrap script in the root layout.
function applyTheme(theme: Theme) {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const dark = theme === 'dark' || (theme === 'system' && prefersDark)
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.classList.toggle('light', !dark)
}

export default function AppearancePage() {
  const [theme, setTheme] = useState<Theme>('system')

  useEffect(() => {
    const saved = (localStorage.getItem(THEME_KEY) as Theme | null) ?? 'system'
    setTheme(saved)
  }, [])

  function choose(next: Theme) {
    setTheme(next)
    localStorage.setItem(THEME_KEY, next)
    applyTheme(next)
  }

  return (
    <div className="px-4 py-8 sm:px-8">
      <div className="mx-auto max-w-2xl lg:[transform:translateX(calc(var(--sidebar,0px)*-0.5))]">
        <h1 className="mb-1 text-2xl font-semibold text-yt-text">Appearance</h1>
        <p className="mb-8 text-sm text-yt-text-muted">Customize how Viewr looks.</p>

        <section className="mb-8">
          <h2 className="mb-4 text-sm font-semibold uppercase tracking-wide text-yt-text-muted">Theme</h2>
          <div className="space-y-2">
            {OPTIONS.map(({ value, label, icon: Icon, hint }) => {
              const active = theme === value
              return (
                <button
                  key={value}
                  onClick={() => choose(value)}
                  className={`flex w-full items-center gap-4 rounded-xl border px-4 py-3 text-left transition-colors ${
                    active ? 'border-blue-500 bg-yt-bg-hover' : 'border-yt-border hover:bg-yt-bg-hover'
                  }`}
                >
                  <Icon size={20} className="shrink-0 text-yt-text" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-yt-text">{label}</p>
                    <p className="text-xs text-yt-text-muted">{hint}</p>
                  </div>
                  {active && <Check size={18} className="text-blue-500" />}
                </button>
              )
            })}
          </div>
        </section>
      </div>
    </div>
  )
}
