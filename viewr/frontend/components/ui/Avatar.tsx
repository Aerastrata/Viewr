import Image from 'next/image'
import { cn } from '@/lib/utils'

interface AvatarProps {
  src?: string
  name: string
  size?: 'xs' | 'sm' | 'md' | 'lg'
  className?: string
}

const sizes = {
  xs: 'w-6 h-6 text-xs',
  sm: 'w-9 h-9 text-sm',
  md: 'w-10 h-10 text-base',
  lg: 'w-14 h-14 text-lg',
}

export function Avatar({ src, name, size = 'md', className }: AvatarProps) {
  const initials = (name ?? '').slice(0, 2).toUpperCase()

  return (
    <div className={cn('relative flex-shrink-0 rounded-full overflow-hidden bg-yt-bg-hover flex items-center justify-center', sizes[size], className)}>
      {src ? (
        <Image src={src} alt={name} fill className="object-cover" sizes="56px" />
      ) : (
        <span className="text-yt-text font-medium select-none">{initials}</span>
      )}
    </div>
  )
}
