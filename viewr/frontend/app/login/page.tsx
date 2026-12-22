'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Logo } from '@/components/ui/Logo'

type Mode = 'signin' | 'create'

export default function LoginPage() {
  const router = useRouter()
  const [mode, setMode] = useState<Mode>('signin')

  // Right after first-run setup there are no accounts yet, so default to
  // "Create account". Once an account exists the screen opens on "Sign in".
  useEffect(() => {
    fetch('/api/setup/status', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && !d.hasAccount) setMode('create') })
      .catch(() => {})
  }, [])
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (!res.ok) {
        setError('Incorrect email or password.')
        return
      }
      window.location.assign('/')
    } finally {
      setBusy(false)
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const res = await fetch('/api/profiles', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error === 'email already in use' ? 'That email is already registered.' : 'Could not create account.')
        return
      }
      // Log straight in with the new credentials.
      const login = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      if (!login.ok) {
        setError('Account created — please sign in.')
        setMode('signin')
        return
      }
      window.location.assign('/')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main
      className="flex min-h-screen flex-col items-center justify-center px-4"
      style={{ backgroundColor: '#0f0f0f' }}
    >
      <div className="mb-10 flex flex-col items-center">
        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-yt-bg-card">
          <Logo size={36} />
        </div>
        <span className="mt-3 text-lg font-medium tracking-wide">
          <span className="text-yt-accent">V</span>
          <span className="text-yt-text">iewr</span>
        </span>
      </div>

      <div className="w-full max-w-sm rounded-2xl bg-yt-bg-card p-8 shadow-xl">
        <h1 className="mb-1 text-xl font-semibold text-yt-text">
          {mode === 'signin' ? 'Sign in' : 'Create account'}
        </h1>
        <p className="mb-6 text-sm text-yt-text-muted">
          {mode === 'signin'
            ? 'Use your Viewr account'
            : 'All fields are required'}
        </p>

        <form onSubmit={mode === 'signin' ? handleSignIn : handleCreate} className="space-y-4">
          {mode === 'create' && (
            <input
              type="text"
              required
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2.5 text-yt-text outline-none focus:border-blue-500"
            />
          )}
          <input
            type="email"
            required
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2.5 text-yt-text outline-none focus:border-blue-500"
          />
          <input
            type="password"
            required
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
            className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2.5 text-yt-text outline-none focus:border-blue-500"
          />

          {error && <p className="text-sm text-yt-accent">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-blue-600 py-2.5 font-medium text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-yt-text-muted">
          {mode === 'signin' ? (
            <button
              type="button"
              onClick={() => { setMode('create'); setError(null) }}
              className="text-blue-400 hover:underline"
            >
              Create account
            </button>
          ) : (
            <button
              type="button"
              onClick={() => { setMode('signin'); setError(null) }}
              className="text-blue-400 hover:underline"
            >
              Already have an account? Sign in
            </button>
          )}
        </div>
      </div>
    </main>
  )
}
