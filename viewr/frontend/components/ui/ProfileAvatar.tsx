export interface ProfileLike {
  name: string
  color: string
  avatar?: string | null
}

/**
 * Renders a profile's picture: the uploaded image if present, otherwise a
 * colored circle with the first initial. Plain <img> because avatars are
 * stored as base64 data URLs, which next/image doesn't need to optimize.
 */
export function ProfileAvatar({
  profile,
  size = 32,
  className = '',
}: {
  profile: ProfileLike
  size?: number
  className?: string
}) {
  const dim = { width: size, height: size }
  if (profile.avatar) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={profile.avatar}
        alt={profile.name}
        style={dim}
        className={`flex-shrink-0 rounded-full object-cover ${className}`}
      />
    )
  }
  return (
    <span
      className={`flex flex-shrink-0 items-center justify-center rounded-full font-medium text-white select-none ${className}`}
      style={{ ...dim, backgroundColor: profile.color, fontSize: size * 0.42 }}
    >
      {profile.name.slice(0, 1).toUpperCase()}
    </span>
  )
}
