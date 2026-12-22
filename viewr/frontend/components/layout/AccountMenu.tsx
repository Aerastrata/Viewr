'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import {
  User, Users, LogOut, Settings, HelpCircle,
  ChevronRight, Plus, ArrowLeft, Check, Lock,
  Database, Palette, Languages, Globe, Keyboard, Info, Monitor, Moon, Sun,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { getProfileId, setProfileId, DEFAULT_PROFILE } from '@/lib/profile'
import { ProfileAvatar } from '@/components/ui/ProfileAvatar'
import { ShortcutsDialog } from '@/components/ui/ShortcutsDialog'

type Theme = 'system' | 'dark' | 'light'

const THEME_KEY = 'viewr:theme'
const SETTINGS_KEY = 'viewr:settings'

// Resolve + apply a theme to <html> by toggling the .dark / .light classes that
// globals.css keys off. Kept in sync with the bootstrap script in the root layout.
function applyTheme(theme: Theme) {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const dark = theme === 'dark' || (theme === 'system' && prefersDark)
  const root = document.documentElement
  root.classList.toggle('dark', dark)
  root.classList.toggle('light', !dark)
}

const THEME_OPTIONS: { value: Theme; label: string; icon: LucideIcon; hint: string }[] = [
  { value: 'system', label: 'Device theme', icon: Monitor, hint: 'Follow your system setting.' },
  { value: 'dark', label: 'Dark', icon: Moon, hint: 'Always use the dark theme.' },
  { value: 'light', label: 'Light', icon: Sun, hint: 'Always use the light theme.' },
]

// Mirrors the Region options in Settings — both write the same viewr:settings.region.
const REGION_OPTS: { value: string; label: string }[] = [
  { value: 'US', label: 'United States' },
  { value: 'GB', label: 'United Kingdom' },
  { value: 'CA', label: 'Canada' },
  { value: 'AU', label: 'Australia' },
  { value: 'DE', label: 'Germany' },
  { value: 'FR', label: 'France' },
  { value: 'JP', label: 'Japan' },
  { value: 'IN', label: 'India' },
  { value: 'BR', label: 'Brazil' },
]

interface Profile {
  id: string
  name: string
  color: string
  accent: string
  avatar?: string | null
  email?: string | null
  locked?: boolean
}

// Colors handed to brand-new profiles, cycled by creation order.
const PALETTE = ['#3ea6ff', '#f43f5e', '#22c55e', '#f59e0b', '#a855f7', '#14b8a6']

export function AccountMenu() {
  const router = useRouter()
  const pathname = usePathname()
  const [profiles, setProfiles] = useState<Profile[]>([])
  const [activeId, setActiveId] = useState(DEFAULT_PROFILE)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<
    'main' | 'switch' | 'create' | 'appearance' | 'language' | 'location' | 'about'
  >('main')
  const [theme, setTheme] = useState<Theme>('system')
  const [region, setRegion] = useState('US')
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [lockTarget, setLockTarget] = useState<Profile | null>(null)
  const [pwd, setPwd] = useState('')
  const [pwdError, setPwdError] = useState(false)
  // New-account form fields (the 'create' view).
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [createError, setCreateError] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  const loadProfiles = useCallback(() => {
    setActiveId(getProfileId())
    fetch('/api/profiles').then(r => r.json()).then(setProfiles).catch(() => {})
  }, [])

  // Refetch on mount, on every route change, and whenever the account page
  // signals an edit — so the corner avatar/name stay in sync live.
  useEffect(() => { loadProfiles() }, [loadProfiles, pathname])

  useEffect(() => {
    window.addEventListener('viewr:profile-updated', loadProfiles)
    return () => window.removeEventListener('viewr:profile-updated', loadProfiles)
  }, [loadProfiles])

  useEffect(() => {
    if (!open) return
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    document.addEventListener('mousedown', onClick)
    return () => document.removeEventListener('mousedown', onClick)
  }, [open])

  // Hydrate the quick-toggle values (theme + location) from localStorage so the
  // menu labels read the user's current choices.
  useEffect(() => {
    setTheme((localStorage.getItem(THEME_KEY) as Theme | null) ?? 'system')
    try {
      const raw = localStorage.getItem(SETTINGS_KEY)
      if (raw) {
        const s = JSON.parse(raw)
        if (typeof s.region === 'string') setRegion(s.region)
      }
    } catch { /* ignore */ }
  }, [open])

  function chooseTheme(next: Theme) {
    setTheme(next)
    try { localStorage.setItem(THEME_KEY, next) } catch { /* ignore */ }
    applyTheme(next)
  }

  function chooseRegion(next: string) {
    setRegion(next)
    try {
      const raw = localStorage.getItem(SETTINGS_KEY)
      const s = raw ? JSON.parse(raw) : {}
      s.region = next
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(s))
    } catch { /* ignore */ }
  }

  function close() {
    setOpen(false)
    setView('main')
    setLockTarget(null)
    setPwd('')
    setPwdError(false)
    setNewName('')
    setNewEmail('')
    setNewPwd('')
    setCreateError(null)
  }

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {})
    window.location.assign('/login')
  }

  function commitSwitch(id: string) {
    setProfileId(id)
    // Full navigation home so server pages + the client feed refetch under the
    // new profile cookie.
    window.location.assign('/')
  }

  function chooseProfile(p: Profile) {
    if (p.id === activeId) { close(); return }
    if (p.locked) { setLockTarget(p); setPwd(''); setPwdError(false); return }
    commitSwitch(p.id)
  }

  async function submitLock() {
    if (!lockTarget) return
    const res = await fetch('/api/profiles/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: lockTarget.id, password: pwd }),
    })
    const { ok } = await res.json()
    if (ok) commitSwitch(lockTarget.id)
    else setPwdError(true)
  }

  async function submitCreate() {
    setCreateError(null)
    if (!newName.trim() || !newEmail.trim() || !newPwd) {
      setCreateError('Name, email and password are required.')
      return
    }
    const color = PALETTE[profiles.length % PALETTE.length]
    const res = await fetch('/api/profiles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newName.trim(), email: newEmail.trim(), password: newPwd, color }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setCreateError(data.error === 'email already in use' ? 'That email is already registered.' : 'Could not create account.')
      return
    }
    // Switch the session to the freshly created account.
    const login = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: newEmail.trim(), password: newPwd }),
    })
    if (login.ok) commitSwitch((await login.json()).id)
  }

  const active = profiles.find(p => p.id === activeId)
  const themeLabel = THEME_OPTIONS.find(o => o.value === theme)?.label ?? 'Device theme'
  const regionLabel = REGION_OPTS.find(o => o.value === region)?.label ?? region

  return (
    <>
    <ShortcutsDialog open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    <div className="relative" ref={ref}>
      <button
        onClick={() => (open ? close() : setOpen(true))}
        className="ml-1 rounded-full ring-2 ring-transparent hover:ring-yt-border"
        aria-label="Account menu"
      >
        {active
          ? <ProfileAvatar profile={active} size={32} />
          : <span className="block h-8 w-8 rounded-full bg-yt-bg-hover" />}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 max-h-[85vh] w-80 overflow-y-auto rounded-xl bg-yt-bg-card shadow-2xl z-50">
          {/* Password gate for locked profiles */}
          {lockTarget ? (
            <div className="p-4">
              <div className="mb-3 flex items-center gap-2 text-yt-text">
                <Lock size={16} /> <span className="font-medium">Enter password</span>
              </div>
              <div className="mb-3 flex items-center gap-3">
                <ProfileAvatar profile={lockTarget} size={36} />
                <span className="text-sm text-yt-text">{lockTarget.name}</span>
              </div>
              <input
                type="password"
                autoFocus
                value={pwd}
                onChange={e => { setPwd(e.target.value); setPwdError(false) }}
                onKeyDown={e => e.key === 'Enter' && submitLock()}
                placeholder="Password"
                className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2 text-sm text-yt-text outline-none focus:border-blue-500"
              />
              {pwdError && <p className="mt-1 text-xs text-yt-accent">Incorrect password</p>}
              <div className="mt-3 flex justify-end gap-2">
                <button onClick={() => setLockTarget(null)} className="rounded-full px-4 py-1.5 text-sm text-yt-text hover:bg-yt-bg-hover">Cancel</button>
                <button onClick={submitLock} className="rounded-full bg-blue-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-blue-500">Unlock</button>
              </div>
            </div>
          ) : view === 'switch' ? (
            <div className="py-2">
              <div className="flex items-center gap-3 px-3 pb-2 pt-1">
                <button onClick={() => setView('main')} className="rounded-full p-1.5 text-yt-text hover:bg-yt-bg-hover" aria-label="Back">
                  <ArrowLeft size={18} />
                </button>
                <span className="font-medium text-yt-text">Switch account</span>
              </div>
              {profiles.map(p => (
                <button key={p.id} onClick={() => chooseProfile(p)}
                  className="flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-yt-bg-hover">
                  <ProfileAvatar profile={p} size={32} />
                  <span className="flex-1 truncate text-sm text-yt-text">{p.name}</span>
                  {p.locked && <Lock size={14} className="text-yt-text-muted" />}
                  {p.id === activeId && <Check size={16} className="text-yt-text" />}
                </button>
              ))}
              <button onClick={() => { setView('create'); setCreateError(null) }}
                className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-yt-text hover:bg-yt-bg-hover">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-yt-bg-hover"><Plus size={16} /></span>
                Add account
              </button>
            </div>
          ) : view === 'create' ? (
            <div className="py-2">
              <div className="flex items-center gap-3 px-3 pb-2 pt-1">
                <button onClick={() => setView('switch')} className="rounded-full p-1.5 text-yt-text hover:bg-yt-bg-hover" aria-label="Back">
                  <ArrowLeft size={18} />
                </button>
                <span className="font-medium text-yt-text">New account</span>
              </div>
              <div className="space-y-3 px-4 py-2">
                <input
                  type="text" autoFocus placeholder="Name" value={newName}
                  onChange={e => { setNewName(e.target.value); setCreateError(null) }}
                  className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2 text-sm text-yt-text outline-none focus:border-blue-500"
                />
                <input
                  type="email" placeholder="Email" value={newEmail}
                  onChange={e => { setNewEmail(e.target.value); setCreateError(null) }}
                  className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2 text-sm text-yt-text outline-none focus:border-blue-500"
                />
                <input
                  type="password" placeholder="Password" value={newPwd}
                  onChange={e => { setNewPwd(e.target.value); setCreateError(null) }}
                  onKeyDown={e => e.key === 'Enter' && submitCreate()}
                  className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2 text-sm text-yt-text outline-none focus:border-blue-500"
                />
                {createError && <p className="text-xs text-yt-accent">{createError}</p>}
                <button onClick={submitCreate}
                  className="w-full rounded-full bg-blue-600 py-2 text-sm font-medium text-white hover:bg-blue-500">
                  Create account
                </button>
              </div>
            </div>
          ) : view === 'appearance' ? (
            <SubPage title="Appearance" onBack={() => setView('main')}>
              <div className="space-y-1 px-2 pb-2">
                {THEME_OPTIONS.map(({ value, label, icon: Icon, hint }) => (
                  <button key={value} onClick={() => chooseTheme(value)}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-yt-bg-hover">
                    <Icon size={18} className="shrink-0 text-yt-text-muted" />
                    <span className="flex-1">
                      <span className="block text-sm text-yt-text">{label}</span>
                      <span className="block text-xs text-yt-text-muted">{hint}</span>
                    </span>
                    {theme === value && <Check size={16} className="shrink-0 text-yt-text" />}
                  </button>
                ))}
              </div>
            </SubPage>
          ) : view === 'language' ? (
            <SubPage title="Display language" onBack={() => setView('main')}>
              <div className="px-2 pb-2">
                <div className="flex items-center gap-3 rounded-lg px-3 py-2">
                  <span className="flex-1 text-sm text-yt-text">English</span>
                  <Check size={16} className="text-yt-text" />
                </div>
                <p className="px-3 pb-1 pt-2 text-xs text-yt-text-muted">
                  Viewr is currently available in English only.
                </p>
              </div>
            </SubPage>
          ) : view === 'location' ? (
            <SubPage title="Location" onBack={() => setView('main')}>
              <div className="max-h-72 overflow-y-auto px-2 pb-2">
                {REGION_OPTS.map(o => (
                  <button key={o.value} onClick={() => chooseRegion(o.value)}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-yt-bg-hover">
                    <span className="flex-1 text-sm text-yt-text">{o.label}</span>
                    {region === o.value && <Check size={16} className="text-yt-text" />}
                  </button>
                ))}
              </div>
            </SubPage>
          ) : view === 'about' ? (
            <SubPage title="About" onBack={() => setView('main')}>
              <div className="px-4 pb-5 pt-2 text-center">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-yt-bg-hover">
                  <Info size={22} className="text-blue-500" />
                </div>
                <p className="text-base font-semibold text-yt-text">Viewr</p>
                <p className="text-xs text-yt-text-muted">Version 0.1.0</p>
                <p className="mt-3 text-sm text-yt-text-muted">A private, self-hosted YouTube front-end powered by Piped.</p>
              </div>
            </SubPage>
          ) : (
            <>
              {/* Account header */}
              <div className="flex flex-col items-center gap-2 border-b border-yt-border px-4 py-5">
                {active && <ProfileAvatar profile={active} size={72} />}
                <div className="text-center">
                  <p className="font-medium text-yt-text">{active?.name}</p>
                  {active?.email && <p className="text-xs text-yt-text-muted">{active.email}</p>}
                </div>
              </div>

              <div className="py-2">
                <MenuItem icon={<User size={18} />} label="Viewr Account"
                  onClick={() => { close(); router.push('/account') }} />
                <MenuItem icon={<Users size={18} />} label="Switch account"
                  trailing={<ChevronRight size={16} />} onClick={() => setView('switch')} />
                <MenuItem icon={<LogOut size={18} />} label="Sign out"
                  onClick={signOut} />
              </div>
              <div className="border-t border-yt-border py-2">
                <MenuItem icon={<Database size={18} />} label="Your data in Viewr"
                  onClick={() => { close(); router.push('/data') }} />
                <MenuItem icon={<Palette size={18} />} label={`Appearance: ${themeLabel}`}
                  trailing={<ChevronRight size={16} />} onClick={() => setView('appearance')} />
                <MenuItem icon={<Languages size={18} />} label="Display language: English"
                  trailing={<ChevronRight size={16} />} onClick={() => setView('language')} />
                <MenuItem icon={<Globe size={18} />} label={`Location: ${regionLabel}`}
                  trailing={<ChevronRight size={16} />} onClick={() => setView('location')} />
                <MenuItem icon={<Keyboard size={18} />} label="Keyboard shortcuts"
                  onClick={() => { close(); setShortcutsOpen(true) }} />
              </div>
              <div className="border-t border-yt-border py-2">
                <MenuItem icon={<Settings size={18} />} label="Settings"
                  onClick={() => { close(); router.push('/settings') }} />
              </div>
              <div className="border-t border-yt-border py-2">
                <MenuItem icon={<HelpCircle size={18} />} label="Help" disabled />
                <MenuItem icon={<Info size={18} />} label="About"
                  trailing={<ChevronRight size={16} />} onClick={() => setView('about')} />
              </div>
            </>
          )}
        </div>
      )}
    </div>
    </>
  )
}

function MenuItem({
  icon, label, trailing, onClick, disabled,
}: {
  icon: React.ReactNode
  label: string
  trailing?: React.ReactNode
  onClick?: () => void
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="flex w-full items-center gap-4 px-4 py-2.5 text-left text-sm text-yt-text hover:bg-yt-bg-hover disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span className="shrink-0 text-yt-text-muted">{icon}</span>
      <span className="flex-1 truncate">{label}</span>
      {trailing}
    </button>
  )
}

// Inline sub-page shell: a back arrow + title header, then arbitrary content.
// Mirrors the Switch-account / New-account views so the middle-section items
// (data, appearance, language, location, shortcuts, about) navigate the same way.
function SubPage({ title, onBack, children }: { title: string; onBack: () => void; children: React.ReactNode }) {
  return (
    <div className="py-2">
      <div className="flex items-center gap-3 px-3 pb-2 pt-1">
        <button onClick={onBack} className="rounded-full p-1.5 text-yt-text hover:bg-yt-bg-hover" aria-label="Back">
          <ArrowLeft size={18} />
        </button>
        <span className="font-medium text-yt-text">{title}</span>
      </div>
      {children}
    </div>
  )
}
