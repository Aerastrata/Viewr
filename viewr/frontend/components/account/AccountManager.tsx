'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Camera, Eye, EyeOff, Check } from 'lucide-react'
import { ProfileAvatar } from '@/components/ui/ProfileAvatar'
import { AvatarEditor } from './AvatarEditor'

interface Profile {
  id: string
  name: string
  color: string
  accent: string
  avatar: string | null
  email: string | null
  locked: boolean
}

const PALETTE = ['#3ea6ff', '#f43f5e', '#22c55e', '#f59e0b', '#a855f7', '#14b8a6', '#ec4899', '#64748b']

export function AccountManager({ profile }: { profile: Profile }) {
  const router = useRouter()
  const [name, setName] = useState(profile.name)
  const [email, setEmail] = useState(profile.email ?? '')
  const [color, setColor] = useState(profile.color)
  const [avatar, setAvatar] = useState<string | null>(profile.avatar)
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [removeLock, setRemoveLock] = useState(false)
  const [showPwd, setShowPwd] = useState(false)
  const [editorFile, setEditorFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function pickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) setEditorFile(f)
    e.target.value = '' // allow re-selecting the same file
  }

  async function save() {
    setError('')
    if (!name.trim()) {
      setError('Name is required')
      return
    }
    if (!email.trim()) {
      setError('Email is required')
      return
    }
    if (password && password !== confirm) {
      setError('Passwords do not match')
      return
    }
    const body: Record<string, unknown> = { name, email, color, accent: color, avatar }
    if (removeLock) body.clearPassword = true
    else if (password) body.password = password

    setSaving(true)
    const res = await fetch(`/api/profiles/${profile.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    setSaving(false)
    if (!res.ok) { setError('Could not save changes'); return }
    setSaved(true)
    setPassword(''); setConfirm(''); setRemoveLock(false)
    setTimeout(() => setSaved(false), 2500)
    // Tell the corner AccountMenu to refetch so the avatar/name update live.
    window.dispatchEvent(new Event('viewr:profile-updated'))
    router.refresh()
  }

  const preview: Profile = { ...profile, name, color, avatar }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="mb-1 text-2xl font-semibold text-yt-text">Viewr Account</h1>
      <p className="mb-8 text-sm text-yt-text-muted">Manage this profile&apos;s picture, name, and security.</p>

      {/* Avatar */}
      <section className="mb-10 flex flex-col items-center gap-4">
        <button
          onClick={() => fileRef.current?.click()}
          className="group relative rounded-full"
          aria-label="Change profile picture"
        >
          <ProfileAvatar profile={preview} size={140} />
          <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/0 text-white opacity-0 transition group-hover:bg-black/40 group-hover:opacity-100">
            <Camera size={28} />
          </span>
        </button>
        <div className="flex items-center gap-3">
          <button onClick={() => fileRef.current?.click()} className="rounded-full border border-yt-border px-4 py-1.5 text-sm text-yt-text hover:bg-yt-bg-hover">
            Upload picture
          </button>
          {avatar && (
            <button onClick={() => setAvatar(null)} className="rounded-full px-4 py-1.5 text-sm text-yt-text-muted hover:bg-yt-bg-hover hover:text-yt-text">
              Remove
            </button>
          )}
        </div>
        <input ref={fileRef} type="file" accept="image/*" onChange={pickFile} className="hidden" />
      </section>

      {/* Profile details */}
      <section className="mb-8 space-y-5">
        <Field label="Display name">
          <input value={name} onChange={e => setName(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Email" hint="Your sign-in identifier.">
          <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="name@example.com" className={inputCls} />
        </Field>
        <Field label="Profile color" hint="Used for the avatar when no picture is set.">
          <div className="flex flex-wrap items-center gap-2">
            {PALETTE.map(c => (
              <button key={c} onClick={() => setColor(c)}
                className="h-8 w-8 rounded-full ring-2 ring-offset-2 ring-offset-yt-bg transition"
                style={{ backgroundColor: c, boxShadow: color === c ? `0 0 0 2px var(--yt-text)` : 'none' }}
                aria-label={`Color ${c}`} />
            ))}
            <input type="color" value={color} onChange={e => setColor(e.target.value)}
              className="h-8 w-10 cursor-pointer rounded border border-yt-border bg-transparent" />
          </div>
        </Field>
      </section>

      {/* Security */}
      <section className="mb-8 space-y-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-yt-text-muted">Security</h2>
        {profile.locked && (
          <label className="flex items-center gap-2 text-sm text-yt-text">
            <input type="checkbox" checked={removeLock} onChange={e => setRemoveLock(e.target.checked)} className="accent-blue-500" />
            Remove password protection
          </label>
        )}
        {!removeLock && (
          <>
            <Field label={profile.locked ? 'New password' : 'Set a password (optional)'} hint="Locks this profile — required to switch into it.">
              <div className="relative">
                <input type={showPwd ? 'text' : 'password'} value={password} onChange={e => setPassword(e.target.value)} className={inputCls} />
                <button onClick={() => setShowPwd(s => !s)} className="absolute right-3 top-1/2 -translate-y-1/2 text-yt-text-muted hover:text-yt-text" aria-label="Toggle password visibility">
                  {showPwd ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </Field>
            {password && (
              <Field label="Confirm password">
                <input type={showPwd ? 'text' : 'password'} value={confirm} onChange={e => setConfirm(e.target.value)} className={inputCls} />
              </Field>
            )}
          </>
        )}
      </section>

      {error && <p className="mb-4 text-sm text-yt-accent">{error}</p>}

      <div className="flex items-center gap-3">
        <button onClick={save} disabled={saving}
          className="flex items-center gap-2 rounded-full bg-blue-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50">
          {saved ? <><Check size={16} /> Saved</> : saving ? 'Saving…' : 'Save changes'}
        </button>
      </div>

      {editorFile && (
        <AvatarEditor
          file={editorFile}
          onCancel={() => setEditorFile(null)}
          onSave={(dataUrl) => { setAvatar(dataUrl); setEditorFile(null) }}
        />
      )}
    </div>
  )
}

const inputCls =
  'w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2.5 text-sm text-yt-text outline-none focus:border-blue-500'

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-yt-text">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-yt-text-muted">{hint}</span>}
    </label>
  )
}
