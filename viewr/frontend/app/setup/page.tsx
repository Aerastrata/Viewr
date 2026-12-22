'use client'

import { useState } from 'react'
import { Logo } from '@/components/ui/Logo'

export default function SetupPage() {
  const [url, setUrl] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      const res = await fetch('/api/setup', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(
          data.error === 'unreachable'
            ? "Couldn't reach a Piped instance at that address."
            : data.error === 'invalid url'
              ? 'That doesn\u2019t look like a valid URL.'
              : data.error === 'already configured'
                ? 'This instance is already set up.'
                : 'Could not save. Please try again.',
        )
        return
      }
      // Configured — continue to account creation / sign in.
      window.location.assign('/login')
    } catch {
      setError('Could not save. Please try again.')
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
        <h1 className="mb-1 text-xl font-semibold text-yt-text">Connect your instance</h1>
        <p className="mb-6 text-sm text-yt-text-muted">
          Enter the address of the Piped instance Viewr should use. You only do
          this once.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-yt-text-muted">Piped instance</label>
            <input
              type="text"
              required
              inputMode="url"
              placeholder="https://pipedapi.example.com"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className="w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2.5 text-yt-text outline-none focus:border-blue-500"
            />
          </div>

          {error && <p className="text-sm text-yt-accent">{error}</p>}

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-full bg-blue-600 py-2.5 font-medium text-white transition hover:bg-blue-500 disabled:opacity-50"
          >
            {busy ? 'Connecting\u2026' : 'Connect'}
          </button>
        </form>
      </div>
    </main>
  )
}
