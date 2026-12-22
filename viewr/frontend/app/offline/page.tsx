import { Logo } from '@/components/ui/Logo'

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-yt-bg gap-4">
      <Logo size={96} className="opacity-40" />
      <h1 className="text-yt-text text-2xl font-semibold">You're offline</h1>
      <p className="text-yt-text-muted">Viewr needs a connection to load videos.</p>
    </main>
  )
}
