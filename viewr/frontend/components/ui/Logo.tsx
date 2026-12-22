import { cn } from '@/lib/utils'

/**
 * Viewr brand mark: an outlined right-pointing play triangle with a blue→indigo
 * gradient. The path is closed (`Z`) with rounded joins so all three lines meet
 * cleanly at the corners.
 */
export function Logo({ size = 24, className }: { size?: number; className?: string }) {
  // Unique gradient id per render so multiple logos on a page don't collide.
  const gradId = `viewr-grad-${size}`
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={cn('flex-shrink-0', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="6" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#38bdf8" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
      </defs>
      <path
        d="M7 4.2 L19.5 12 L7 19.8 Z"
        stroke={`url(#${gradId})`}
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * Logo mark + "Viewr" wordmark with a blue capital V. Used in the topbar, TV
 * nav, and login screen so the brand is consistent everywhere.
 */
export function BrandWordmark({
  size = 22,
  textClassName,
  className,
}: {
  size?: number
  textClassName?: string
  className?: string
}) {
  return (
    <span className={cn('flex items-center gap-1.5', className)}>
      <Logo size={size} />
      <span className={cn('font-bold tracking-tight', textClassName)}>
        <span className="text-yt-accent">V</span>
        <span className="text-yt-text">iewr</span>
      </span>
    </span>
  )
}
