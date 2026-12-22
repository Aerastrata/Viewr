'use client'

import { useEffect, useRef, useState } from 'react'
import {
  Check, Server, RefreshCw, Play, PanelsTopLeft, Globe, ShieldCheck, SkipForward,
  Hand, LayoutDashboard, Rows3, Film, ThumbsUp, Megaphone, Image as ImageIcon, Tv,
  SlidersHorizontal, Filter, Settings, Gauge, MonitorPlay, ChevronRight,
  Search, ArrowLeft,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

const inputCls =
  'w-full rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2.5 text-sm text-yt-text outline-none focus:border-blue-500'

const SETTINGS_KEY = 'viewr:settings'

type IconType = LucideIcon

// Player / privacy / content preferences, mirrored from the relevant subset of
// Piped's own Preferences screen plus the ReVanced settings catalogue. Persisted
// to localStorage; the player and feeds can read these as they get wired up.
interface Settings {
  // Player
  autoplayNext: boolean
  countdown: number
  autoCaptions: boolean
  audioOnly: boolean
  preferHls: boolean
  defaultQuality: string
  bufferingGoal: number
  codecs: { av1: boolean; vp9: boolean; avc: boolean }
  loopVideo: boolean
  hidePlayerTitle: boolean
  forceOriginalAudio: boolean
  customSpeedMenu: boolean
  // Watch page layout
  minimizeComments: boolean
  minimizeDescription: boolean
  minimizeRecommendations: boolean
  // General
  startPage: string
  // Region
  region: string
  // Privacy
  searchSuggestions: boolean
  storeSearchHistory: boolean
  storeWatchHistory: boolean
  // Content
  hideShorts: boolean
  englishOnly: boolean
  // Ads
  hideMerchShelf: boolean
  hidePaidPromotion: boolean
  hideShoppingLinks: boolean
  // SponsorBlock
  sponsorblock: boolean
  skipSponsors: string
  skipSelfPromo: string
  skipInteraction: string
  // Gestures & controls
  swipeVolume: boolean
  swipeBrightness: boolean
  doubleTapSeek: boolean
  doubleTapSeconds: number
  rememberSpeed: boolean
  defaultSpeed: string
  miniplayer: boolean
  // Player layout
  hideEndScreenCards: boolean
  hideInfoCards: boolean
  hideWatermark: boolean
  hideAutoplayToggle: boolean
  hideCaptionsButton: boolean
  showChapters: boolean
  customSeekbarColor: boolean
  seekbarColor: string
  // Feed & layout
  hideBreakingNews: boolean
  hideMixPlaylists: boolean
  hidePeopleAlsoWatched: boolean
  hideCommunityPosts: boolean
  hideMembersShelf: boolean
  hideFilterChips: boolean
  hideUploadTime: boolean
  hideViewCount: boolean
  hideMoviesSection: boolean
  // Shorts (per-surface, when not hidden globally)
  hideShortsHome: boolean
  hideShortsSubscriptions: boolean
  hideShortsSearch: boolean
  hideShortsNavButton: boolean
  hideShortsChannel: boolean
  // Data & community
  showDislikes: boolean
  altThumbnails: boolean
  altTitles: boolean
  sanitizeShareLinks: boolean
}

const DEFAULTS: Settings = {
  autoplayNext: true,
  countdown: 5,
  autoCaptions: false,
  audioOnly: false,
  preferHls: false,
  defaultQuality: 'auto',
  bufferingGoal: 10,
  codecs: { av1: false, vp9: true, avc: true },
  loopVideo: false,
  hidePlayerTitle: false,
  forceOriginalAudio: true,
  customSpeedMenu: true,
  minimizeComments: false,
  minimizeDescription: true,
  minimizeRecommendations: false,
  startPage: 'home',
  region: 'US',
  searchSuggestions: true,
  storeSearchHistory: false,
  storeWatchHistory: true,
  hideShorts: true,
  englishOnly: true,
  hideMerchShelf: true,
  hidePaidPromotion: true,
  hideShoppingLinks: true,
  sponsorblock: true,
  skipSponsors: 'auto',
  skipSelfPromo: 'auto',
  skipInteraction: 'auto',
  swipeVolume: true,
  swipeBrightness: true,
  doubleTapSeek: true,
  doubleTapSeconds: 5,
  rememberSpeed: true,
  defaultSpeed: '1',
  miniplayer: true,
  hideEndScreenCards: false,
  hideInfoCards: false,
  hideWatermark: true,
  hideAutoplayToggle: false,
  hideCaptionsButton: false,
  showChapters: true,
  customSeekbarColor: false,
  seekbarColor: 'blue',
  hideBreakingNews: true,
  hideMixPlaylists: false,
  hidePeopleAlsoWatched: false,
  hideCommunityPosts: false,
  hideMembersShelf: false,
  hideFilterChips: false,
  hideUploadTime: false,
  hideViewCount: false,
  hideMoviesSection: true,
  hideShortsHome: true,
  hideShortsSubscriptions: true,
  hideShortsSearch: true,
  hideShortsNavButton: true,
  hideShortsChannel: true,
  showDislikes: true,
  altThumbnails: false,
  altTitles: false,
  sanitizeShareLinks: true,
}

const QUALITY_OPTS = [
  { value: 'auto', label: 'Auto' },
  { value: '2160', label: '2160p' },
  { value: '1440', label: '1440p' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' },
  { value: '360', label: '360p' },
]

const STARTPAGE_OPTS = [
  { value: 'home', label: 'Home' },
  { value: 'subscriptions', label: 'Subscriptions' },
  { value: 'trending', label: 'Trending' },
  { value: 'library', label: 'Library' },
]

const REGION_OPTS = [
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

const SKIP_OPTS = [
  { value: 'off', label: 'Disabled' },
  { value: 'manual', label: 'Manually' },
  { value: 'auto', label: 'Automatically' },
]

const SPEED_OPTS = ['0.25', '0.5', '0.75', '1', '1.25', '1.5', '1.75', '2']
  .map(v => ({ value: v, label: `${v}×` }))

const THUMB_OPTS = [
  { value: 'original', label: 'Original thumbnails' },
  { value: 'dearrow-original', label: 'DeArrow & original' },
  { value: 'dearrow-still', label: 'DeArrow & still captures' },
  { value: 'still', label: 'Still captures' },
]

const STILL_TIME_OPTS = [
  { value: 'start', label: 'Beginning of video' },
  { value: 'middle', label: 'Middle of video' },
  { value: 'end', label: 'End of video' },
]

const SEEKBAR_OPTS = [
  { value: 'blue', hex: '#3b82f6' },
  { value: 'red', hex: '#ff0000' },
  { value: 'green', hex: '#22c55e' },
  { value: 'purple', hex: '#a855f7' },
  { value: 'pink', hex: '#ec4899' },
  { value: 'amber', hex: '#f59e0b' },
  { value: 'white', hex: '#ffffff' },
]

// ── Settings catalogue ───────────────────────────────────────────────────────
// Each category is a list of rows. `key`-bearing rows are interactive and bound
// to a Settings field; rows without a `key` (disabled) are greyed-out catalogue
// entries — ReVanced options Viewr mirrors for parity but cannot act on.
interface Row {
  kind: 'toggle' | 'select' | 'stepper' | 'custom'
  key?: keyof Settings
  label: string
  hint?: string
  disabled?: boolean
  value?: boolean        // fixed display value for greyed toggles
  options?: { value: string; label: string }[]
  fixedValue?: string    // fixed display value for greyed selects
  min?: number
  max?: number
  suffix?: string
  id?: string            // custom-row identifier
  visible?: (s: Settings) => boolean
}

const t = (key: keyof Settings, label: string, hint?: string): Row => ({ kind: 'toggle', key, label, hint })
const g = (label: string, hint: string, value = true): Row => ({ kind: 'toggle', label, hint, disabled: true, value })
const sel = (key: keyof Settings, label: string, options: Row['options'], hint?: string): Row => ({ kind: 'select', key, label, options, hint })
const gsel = (label: string, options: Row['options'], fixedValue: string, hint?: string): Row => ({ kind: 'select', label, options, fixedValue, disabled: true, hint })
const num = (key: keyof Settings, label: string, min: number, max: number, suffix?: string, hint?: string): Row => ({ kind: 'stepper', key, label, min, max, suffix, hint })
const cust = (id: string, label: string, hint?: string): Row => ({ kind: 'custom', id, label, hint })

interface Category { key: string; title: string; icon: IconType; rows: Row[] }

const CATEGORIES: Category[] = [
  {
    key: 'backend', title: 'Backend', icon: Server, rows: [
      cust('backend', 'Piped instance', 'The address Viewr fetches videos, search, and channels from.'),
    ],
  },
  {
    key: 'ads', title: 'Shopping & promotions', icon: Megaphone, rows: [
      t('hideMerchShelf', 'Hide merchandise & product shelves', 'Remove creator store / merchandise shelves under the player.'),
      t('hideShoppingLinks', 'Hide shopping links', 'Strip shopping links from video descriptions.'),
      t('hidePaidPromotion', 'Hide paid-promotion label', 'Hide the “Includes paid promotion” banner.'),
    ],
  },
  {
    key: 'altThumbnails', title: 'Alternative thumbnails', icon: ImageIcon, rows: [
      t('altThumbnails', 'DeArrow thumbnails', 'Use crowd-sourced DeArrow thumbnails instead of clickbait stills, everywhere.'),
      gsel('Home feed source', THUMB_OPTS, 'original', 'Viewr applies DeArrow globally.'),
      gsel('Subscriptions source', THUMB_OPTS, 'original', 'Viewr applies DeArrow globally.'),
      gsel('Library source', THUMB_OPTS, 'original', 'Viewr applies DeArrow globally.'),
      gsel('Playlists & recommendations source', THUMB_OPTS, 'original', 'Viewr applies DeArrow globally.'),
      gsel('Search results source', THUMB_OPTS, 'original', 'Viewr applies DeArrow globally.'),
      g('Toast when DeArrow API is unavailable', 'Not surfaced in Viewr.', false),
      g('Use fast still captures', 'No still-capture pipeline in Viewr.', false),
      gsel('Still-capture timing', STILL_TIME_OPTS, 'middle', 'No still-capture pipeline in Viewr.'),
    ],
  },
  {
    key: 'general', title: 'General', icon: Settings, rows: [
      sel('startPage', 'Default start page', STARTPAGE_OPTS, 'Which page Viewr opens to on launch.'),
      g('Custom component filters', 'No custom-filter engine in Viewr.', false),
      g('Customize navigation buttons', 'Sidebar is fixed in Viewr.', false),
      g('Customize toolbar', 'Top bar is fixed in Viewr.', false),
      g('Always change start page', 'Start page applies every launch in Viewr.', false),
      g('Disable translucent status bar', 'No native status bar in Viewr.', false),
      g('Solid loading screen', 'No splash/loading screen in Viewr.', false),
      g('Custom header logo', 'Logo is fixed in Viewr.', false),
      g('Layout form factor', 'Responsive layout is automatic in Viewr.', false),
      g('Remove viewer-discretion dialog', 'Not surfaced by Viewr.', false),
      g('Spoof app version', "Not applicable — Viewr isn't the YouTube app.", false),
    ],
  },
  {
    key: 'player', title: 'Player', icon: Play, rows: [
      t('autoplayNext', 'Autoplay next video', 'Play the next “up next” suggestion when a video ends.'),
      num('countdown', 'Countdown to next video', 0, 30, 's', 'Seconds before autoplay advances.'),
      t('autoCaptions', 'Auto-display captions', 'Turn subtitles on by default when available.'),
      t('audioOnly', 'Audio only', 'Skip video and stream audio only.'),
      t('preferHls', 'Prefer HLS over DASH', 'Use the HLS manifest when both are offered.'),
      sel('defaultQuality', 'Default quality', QUALITY_OPTS),
      num('bufferingGoal', 'Buffering goal', 1, 60, 's', 'Seconds of video to buffer ahead.'),
      cust('codecs', 'Enabled codecs'),
      t('loopVideo', 'Loop video', 'Restart the video automatically when it ends.'),
      g('Disable ambient mode in fullscreen', "No ambient glow in Viewr's player."),
      g('Disable double-tap chapter skip', 'No chapter-skip gesture in Viewr.', false),
      g('Disable rolling number animations', 'Not used in Viewr.', false),
      g('Exit fullscreen at end of video', 'Not implemented in Viewr.', false),
      g('Open videos in fullscreen portrait', 'Not implemented in Viewr.', false),
      g('Custom player overlay opacity', 'Not configurable in Viewr.', false),
      g('Haptic feedback', 'No haptics on web.', false),
    ],
  },
  {
    key: 'gestures', title: 'Gestures & controls', icon: Hand, rows: [
      t('swipeVolume', 'Swipe for volume', 'Drag up/down on the right of the player to change volume.'),
      t('swipeBrightness', 'Swipe for brightness', 'Drag up/down on the left of the player to change brightness.'),
      t('doubleTapSeek', 'Double-tap to seek', 'Double-tap the player edges to skip forward or back.'),
      { ...num('doubleTapSeconds', 'Double-tap seek length', 1, 30, 's'), visible: s => s.doubleTapSeek },
      t('rememberSpeed', 'Remember playback speed', 'Reuse the last speed you set on the next video.'),
      sel('defaultSpeed', 'Default playback speed', SPEED_OPTS),
      t('miniplayer', 'Miniplayer while scrolling', 'Shrink the player into a corner when you scroll the page.'),
    ],
  },
  {
    key: 'playerLayout', title: 'Player layout', icon: LayoutDashboard, rows: [
      t('hideEndScreenCards', 'Hide end-screen cards', 'Suppress the suggested-video overlay at the end.'),
      t('hideInfoCards', 'Hide info cards', 'Hide the “i” info cards during playback.'),
      t('hideWatermark', 'Hide channel watermark', 'Remove the channel branding overlay.'),
      t('hideAutoplayToggle', 'Hide autoplay toggle', 'Remove the autoplay switch from the controls.'),
      t('hideCaptionsButton', 'Hide captions button', 'Remove the subtitles button from the controls.'),
      t('showChapters', 'Show chapters in seekbar', 'Split the seekbar into chapter segments when available.'),
      t('hidePlayerTitle', 'Hide video title in player overlay', 'Remove the title shown over the player.'),
      g('Hide Cast button', 'No Cast support on web.'),
      g('Hide channel bar', "Not rendered in Viewr's player overlay.", false),
      g('Hide Collapse button', "Not rendered in Viewr's player overlay.", false),
      g('Hide crowdfunding box', "Not rendered in Viewr's player overlay.", false),
      g('Hide emergency / medical panels', "Not rendered in Viewr's player overlay."),
      g('Hide end-screen suggested video', "Not rendered in Viewr's player overlay.", false),
      g('Hide Fullscreen button', 'Fullscreen control is core to Viewr.', false),
      g('Hide info panels', "Not rendered in Viewr's player overlay."),
      g('Hide Join button', "Memberships aren't surfaced in Viewr."),
      g('Hide live-chat replay button', "Not rendered in Viewr's player overlay.", false),
      g('Hide player popup panels', "Not rendered in Viewr's player overlay.", false),
      g('Hide Previous & Next buttons', "Not rendered in Viewr's player overlay.", false),
      g('Hide quick actions', "Not rendered in Viewr's player overlay.", false),
      g('Hide related-videos overlay', "Not rendered in Viewr's player overlay.", false),
      g('Hide subscribers community guidelines', "Not rendered in Viewr's player overlay."),
      g('Hide timed reactions', "Not rendered in Viewr's player overlay."),
      g('Hide autoplay preview', "Not rendered in Viewr's player overlay.", false),
    ],
  },
  {
    key: 'seekbar', title: 'Seekbar', icon: Gauge, rows: [
      t('customSeekbarColor', 'Enable custom seekbar color', 'Override the default seekbar tint.'),
      cust('seekbar', 'Seekbar color', 'Tint of the played progress and handle.'),
      g('Disable precise seeking gesture', "Not exposed by Viewr's player.", false),
      g('Enable fullscreen large seekbar', "Not exposed by Viewr's player.", false),
      g('Enable slide to seek', "Not exposed by Viewr's player.", false),
      g('Enable tap to seek', "Not exposed by Viewr's player.", false),
      g('Hide player seekbar', "Not exposed by Viewr's player.", false),
      g('Hide seekbar thumbnail previews', "Not exposed by Viewr's player.", false),
      g('Hide video timestamp', "Not exposed by Viewr's player.", false),
    ],
  },
  {
    key: 'video', title: 'Video', icon: MonitorPlay, rows: [
      t('forceOriginalAudio', 'Force original audio language', 'Request the original audio track instead of a dub.'),
      t('customSpeedMenu', 'Custom playback-speed menu', 'Offer the extended 0.25×–2× speed menu.'),
      g('Default video quality (mobile / Wi-Fi)', 'Set a single default quality under Player.', false),
      g('Remember video quality changes', 'Not configurable separately in Viewr.', false),
      g('Default / remember Shorts quality', 'No dedicated Shorts player in Viewr.', false),
      g('Show advanced video quality menu', 'Viewr already shows all qualities.'),
      g('Disable HDR video', 'Controlled by the codec selection under Player.', false),
      g('Force AVC (H.264)', 'Use the codec chips under Player instead.', false),
      g('Default playback speed', 'Set the default speed under Gestures & controls.', false),
      g('Remember playback-speed changes', 'Set under Gestures & controls instead.', false),
      g('Custom playback speeds', 'Not customizable in Viewr.', false),
      g('Custom tap-and-hold speed', 'Not configurable in Viewr.', false),
    ],
  },
  {
    key: 'watch', title: 'Watch page', icon: PanelsTopLeft, rows: [
      t('minimizeComments', 'Minimize comments by default'),
      t('minimizeDescription', 'Minimize description by default'),
      t('minimizeRecommendations', 'Minimize recommendations by default'),
    ],
  },
  {
    key: 'feed', title: 'Feed', icon: Rows3, rows: [
      t('hideFilterChips', 'Hide filter / chips bar', 'Remove the category chips above the home feed.'),
      t('hideBreakingNews', 'Hide horizontal shelves', 'Remove breaking-news, continue-watching, “explore more channels”, shopping and similar rows.'),
      t('hideMixPlaylists', 'Hide mix playlists', 'Remove auto-generated “Mix” entries from results.'),
      t('hideMoviesSection', 'Hide movies & shows shelf', 'Remove the movies / shows section from feeds.'),
      t('hidePeopleAlsoWatched', 'Hide recommendation labels', 'Hide “People also watched” / “You might also like” labels.'),
      t('hideCommunityPosts', 'Hide community posts', 'Keep channel community posts out of feeds.'),
      t('hideUploadTime', 'Hide upload time on cards', 'Remove the “x days ago” line from video cards.'),
      t('hideViewCount', 'Hide view count on cards', 'Remove the view-count line from video cards.'),
      g('Feed flyout menu filter', 'No feed flyout menu in Viewr.', false),
      g('Hide album cards', "Not rendered in Viewr's feed.", false),
      g('Hide artist cards', "Not rendered in Viewr's feed.", false),
      g('Hide compact banners', "Not rendered in Viewr's feed."),
      g('Hide expandable card', "Not rendered in Viewr's feed."),
      g('Hide floating microphone button', 'No voice-search button in Viewr.'),
      g('Hide image shelf', "Not rendered in Viewr's search."),
      g('Hide latest posts', "Not rendered in Viewr's feed."),
      g('Hide “Latest videos” button', 'Not rendered in Viewr.', false),
      g('Hide “Notify me” button', 'Not rendered in Viewr.'),
      g('Hide Playables', 'No Playables in Viewr.'),
      g('Hide “Show more” button', "Not rendered in Viewr's search."),
      g('Hide surveys', 'No surveys in Viewr.'),
      g('Hide ticket shelf', 'Not rendered in Viewr.', false),
      g('Hide visual spacer', "Not applicable to Viewr's layout."),
      g('Hide “You may like” section', 'Not rendered in Viewr.'),
      g('Hide YouTube Doodles', 'No animated logo in Viewr.', false),
    ],
  },
  {
    key: 'channel', title: 'Channel page', icon: Tv, rows: [
      t('hideMembersShelf', 'Hide members-only shelf', 'Remove channel-membership rows on the channel page.'),
      g('Channel tab name filter', 'No per-channel tab filtering in Viewr.', false),
      g('Hide Community button', 'Channel layout differs in Viewr.'),
      g('Hide “For You” shelf', 'Not rendered on Viewr channel pages.', false),
      g('Hide Join button', "Memberships aren't surfaced in Viewr.", false),
      g('Hide links preview', 'Channel layout differs in Viewr.'),
      g('Hide Store button', 'Not rendered on Viewr channel pages.'),
      g('Hide Subscribe button', 'Subscribe control is core to Viewr.', false),
    ],
  },
  {
    key: 'filterBar', title: 'Filter bar', icon: SlidersHorizontal, rows: [
      g('Hide in feeds', 'Use the global chips toggle in Feed instead.', false),
      g('Hide in related videos', 'Use the global chips toggle in Feed instead.', false),
      g('Hide in search results', 'Use the global chips toggle in Feed instead.', false),
      g('Hide in watch history', 'Use the global chips toggle in Feed instead.', false),
    ],
  },
  {
    key: 'keyword', title: 'Keyword filtering', icon: Filter, rows: [
      g('Hide Home videos by keywords', "Keyword filtering isn't implemented in Viewr.", false),
      g('Hide Subscriptions videos by keywords', "Keyword filtering isn't implemented in Viewr.", false),
      g('Hide search results by keywords', "Keyword filtering isn't implemented in Viewr.", false),
    ],
  },
  {
    key: 'shorts', title: 'Shorts', icon: Film, rows: [
      t('hideShorts', 'Hide Shorts everywhere', 'Master switch — keeps short-form clips out of every surface.'),
      { ...t('hideShortsHome', 'Hide Shorts on home'), visible: s => !s.hideShorts },
      { ...t('hideShortsSubscriptions', 'Hide Shorts in subscriptions'), visible: s => !s.hideShorts },
      { ...t('hideShortsSearch', 'Hide Shorts in search'), visible: s => !s.hideShorts },
      { ...t('hideShortsChannel', 'Hide Shorts on channel page'), visible: s => !s.hideShorts },
      { ...t('hideShortsNavButton', 'Hide Shorts navigation button'), visible: s => !s.hideShorts },
      g('Customize Shorts player components', 'No dedicated Shorts player in Viewr.', false),
      g('Autoplay / repeat Shorts', 'No dedicated Shorts player in Viewr.', false),
      g('Shorts background play', 'No dedicated Shorts player in Viewr.'),
      g('Disable resuming Shorts player', 'No dedicated Shorts player in Viewr.', false),
      g('Hide Shorts in video description', 'Not rendered in Viewr descriptions.', false),
    ],
  },
  {
    key: 'region', title: 'Region', icon: Globe, rows: [
      sel('region', 'Country / region', REGION_OPTS, 'Used for trending and recommendations.'),
    ],
  },
  {
    key: 'privacy', title: 'Privacy & content', icon: ShieldCheck, rows: [
      t('searchSuggestions', 'Show search suggestions'),
      t('storeSearchHistory', 'Store search history'),
      t('storeWatchHistory', 'Store watch history'),
      t('englishOnly', 'English results only', 'Filter out non-English videos.'),
    ],
  },
  {
    key: 'sponsorblock', title: 'SponsorBlock', icon: SkipForward, rows: [
      t('sponsorblock', 'Enable SponsorBlock', 'Skip sponsor and self-promo segments.'),
      { ...sel('skipSponsors', 'Skip sponsors', SKIP_OPTS), visible: s => s.sponsorblock },
      { ...sel('skipSelfPromo', 'Skip self-promotion', SKIP_OPTS), visible: s => s.sponsorblock },
      { ...sel('skipInteraction', 'Skip interaction reminders', SKIP_OPTS), visible: s => s.sponsorblock },
    ],
  },
  {
    key: 'data', title: 'Data & community', icon: ThumbsUp, rows: [
      t('showDislikes', 'Show dislike counts', 'Restore dislikes via the Return YouTube Dislike API.'),
      t('altTitles', 'DeArrow titles', 'Use crowd-sourced, de-clickbaited video titles.'),
      t('sanitizeShareLinks', 'Sanitize share links', 'Strip tracking parameters when copying video links.'),
    ],
  },
]

export function SettingsForm({ initialPipedUrl }: { initialPipedUrl: string }) {
  const [pipedUrl, setPipedUrl] = useState(initialPipedUrl)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  const [s, setS] = useState<Settings>(DEFAULTS)

  // Navigation: a category key opens its detail page; search overrides both.
  const [active, setActive] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')

  // Gate writes until the initial server load lands, so the first fetched value
  // doesn't get clobbered by an in-flight default before the user touches anything.
  const loaded = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Push the whole settings blob to the profile's row, debounced. The server
  // stores it as one JSON object keyed by profile, so a change made on the web
  // follows the profile to the native app and back.
  function persist(next: Settings) {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => { /* offline / transient — localStorage still holds it */ })
    }, 600)
  }

  // Load order: localStorage first (instant, also feeds player/feeds), then the
  // server blob layered on top. If the profile has no server settings yet, seed
  // it from whatever local/default state we have so the first sync isn't empty.
  useEffect(() => {
    let local: Partial<Settings> = {}
    try {
      const raw = localStorage.getItem(SETTINGS_KEY)
      if (raw) local = JSON.parse(raw)
    } catch { /* ignore */ }

    let cancelled = false
    ;(async () => {
      let server: Partial<Settings> | null = null
      try {
        const res = await fetch('/api/settings')
        if (res.ok) server = await res.json()
      } catch { /* offline — fall back to local */ }
      if (cancelled) return

      const merged = { ...DEFAULTS, ...local, ...(server ?? {}) }
      setS(merged)
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(merged)) } catch { /* ignore */ }
      // No server row yet: seed it from the merged state.
      if (server && Object.keys(server).length === 0) persist(merged)
      loaded.current = true
    })()

    return () => { cancelled = true }
  }, [])

  function set(key: keyof Settings, value: unknown) {
    setS(prev => {
      const next = { ...prev, [key]: value }
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)) } catch { /* ignore */ }
      if (loaded.current) persist(next)
      return next
    })
  }

  async function savePiped() {
    setError('')
    if (!pipedUrl.trim()) { setError('Enter a Piped instance URL.'); return }
    setSaving(true)
    try {
      const res = await fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pipedUrl }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(
          data.error === 'unreachable' ? "Couldn't reach a Piped instance at that address."
            : data.error === 'invalid url' ? 'That doesn’t look like a valid URL.'
            : 'Could not save. Please try again.',
        )
        return
      }
      setPipedUrl(data.pipedUrl ?? pipedUrl)
      setSaved(true)
      setTimeout(() => setSaved(false), 2500)
    } catch {
      setError('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  function renderCustom(id: string) {
    switch (id) {
      case 'backend':
        return (
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-yt-text">Piped instance</span>
            <div className="flex gap-2">
              <input
                value={pipedUrl}
                onChange={e => { setPipedUrl(e.target.value); setError('') }}
                placeholder="https://pipedapi.example.com"
                inputMode="url"
                autoCapitalize="none"
                spellCheck={false}
                className={inputCls}
              />
              <button
                onClick={savePiped}
                disabled={saving}
                className="flex shrink-0 items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {saved ? <><Check size={16} /> Saved</> : saving ? <><RefreshCw size={16} className="animate-spin" /> Testing…</> : 'Save'}
              </button>
            </div>
            <span className="mt-1 block text-xs text-yt-text-muted">
              The address Viewr fetches videos, search, and channels from. Validated before saving.
            </span>
            {error && <span className="mt-1 block text-xs text-yt-accent">{error}</span>}
          </label>
        )
      case 'codecs':
        return (
          <div>
            <p className="mb-2 text-sm font-medium text-yt-text">Enabled codecs</p>
            <div className="flex flex-wrap gap-2">
              {(['av1', 'vp9', 'avc'] as const).map(c => (
                <Chip key={c} label={c.toUpperCase()} active={s.codecs[c]}
                  onClick={() => set('codecs', { ...s.codecs, [c]: !s.codecs[c] })} />
              ))}
            </div>
          </div>
        )
      case 'seekbar':
        return (
          <div className={`flex items-center justify-between gap-4 ${s.customSeekbarColor ? '' : 'opacity-40'}`}>
            <div>
              <p className="text-sm font-medium text-yt-text">Seekbar color</p>
              <p className="mt-0.5 text-xs text-yt-text-muted">Tint of the played progress and handle.</p>
            </div>
            <div className={`flex shrink-0 flex-wrap justify-end gap-2 ${s.customSeekbarColor ? '' : 'pointer-events-none'}`}>
              {SEEKBAR_OPTS.map(c => (
                <button key={c.value} onClick={() => set('seekbarColor', c.value)}
                  aria-label={c.value} title={c.value} disabled={!s.customSeekbarColor}
                  className={`h-6 w-6 rounded-full ring-2 ring-offset-2 ring-offset-yt-bg transition ${s.seekbarColor === c.value ? 'ring-white' : 'ring-transparent'}`}
                  style={{ backgroundColor: c.hex }} />
              ))}
            </div>
          </div>
        )
      default:
        return null
    }
  }

  function renderRow(row: Row, key: React.Key) {
    if (row.visible && !row.visible(s)) return null
    switch (row.kind) {
      case 'toggle':
        return (
          <Toggle key={key} label={row.label} hint={row.hint} disabled={row.disabled}
            checked={row.key ? Boolean(s[row.key]) : Boolean(row.value)}
            onChange={v => { if (row.key) set(row.key, v) }} />
        )
      case 'select':
        return (
          <Select key={key} label={row.label} hint={row.hint} disabled={row.disabled}
            value={row.key ? String(s[row.key]) : (row.fixedValue ?? '')} options={row.options ?? []}
            onChange={v => { if (row.key) set(row.key, v) }} />
        )
      case 'stepper':
        return (
          <Stepper key={key} label={row.label} hint={row.hint} disabled={row.disabled}
            value={Number(s[row.key!])} min={row.min ?? 0} max={row.max ?? 100} suffix={row.suffix}
            onChange={v => { if (row.key) set(row.key, v) }} />
        )
      case 'custom':
        return <div key={key}>{renderCustom(row.id!)}</div>
    }
  }

  const q = query.trim().toLowerCase()
  const results = q
    ? CATEGORIES
        .map(cat => ({
          cat,
          rows: cat.rows.filter(r =>
            !(r.visible && !r.visible(s)) &&
            (r.label.toLowerCase().includes(q) || (r.hint?.toLowerCase().includes(q) ?? false) || cat.title.toLowerCase().includes(q)),
          ),
        }))
        .filter(x => x.rows.length > 0)
    : []

  const wrap = 'mx-auto max-w-2xl lg:[transform:translateX(calc(var(--sidebar,0px)*-0.5))]'

  // ── Search mode ────────────────────────────────────────────────────────────
  if (searching) {
    return (
      <div className={wrap}>
        <div className="mb-6 flex items-center gap-3">
          <button onClick={() => { setSearching(false); setQuery('') }} aria-label="Back"
            className="rounded-full p-2 text-yt-text hover:bg-yt-bg-hover"><ArrowLeft size={20} /></button>
          <div className="relative flex-1">
            <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-yt-text-muted" />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)}
              placeholder="Search settings" className={`${inputCls} pl-9`} />
          </div>
        </div>
        {q === '' ? (
          <p className="text-sm text-yt-text-muted">Type to search every setting.</p>
        ) : results.length === 0 ? (
          <p className="text-sm text-yt-text-muted">No settings match “{query}”.</p>
        ) : (
          results.map(group => (
            <section key={group.cat.key} className="mb-8">
              <button onClick={() => { setSearching(false); setQuery(''); setActive(group.cat.key) }}
                className="mb-4 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-yt-text-muted hover:text-yt-text">
                <group.cat.icon size={14} />{group.cat.title}
              </button>
              <div className="space-y-5">{group.rows.map((r, i) => renderRow(r, `${group.cat.key}-${i}`))}</div>
            </section>
          ))
        )}
      </div>
    )
  }

  // ── Category detail page ─────────────────────────────────────────────────────
  const current = CATEGORIES.find(c => c.key === active)
  if (current) {
    return (
      <div className={wrap}>
        <div className="mb-6 flex items-center gap-3">
          <button onClick={() => setActive(null)} aria-label="Back to settings"
            className="rounded-full p-2 text-yt-text hover:bg-yt-bg-hover"><ArrowLeft size={20} /></button>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-yt-text">
            <current.icon size={22} />{current.title}
          </h1>
        </div>
        <div className="space-y-5">{current.rows.map((r, i) => renderRow(r, `${current.key}-${i}`))}</div>
      </div>
    )
  }

  // ── Hub: category list ───────────────────────────────────────────────────────
  return (
    <div className={wrap}>
      <div className="mb-1 flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-yt-text">Settings</h1>
        <button onClick={() => setSearching(true)} aria-label="Search settings"
          className="rounded-full p-2 text-yt-text hover:bg-yt-bg-hover"><Search size={20} /></button>
      </div>
      <p className="mb-6 text-sm text-yt-text-muted">Instance, player, content, and privacy preferences.</p>
      <div className="space-y-1.5">
        {CATEGORIES.map(cat => (
          <button key={cat.key} onClick={() => setActive(cat.key)}
            className="flex w-full items-center gap-4 rounded-xl border border-yt-border px-4 py-3.5 text-left transition-colors hover:bg-yt-bg-hover">
            <cat.icon size={20} className="shrink-0 text-yt-text-muted" />
            <span className="flex-1 text-sm font-medium text-yt-text">{cat.title}</span>
            <ChevronRight size={18} className="shrink-0 text-yt-text-muted" />
          </button>
        ))}
      </div>
    </div>
  )
}

// `disabled` renders a setting as a non-interactive, greyed-out catalogue entry —
// used for ReVanced options Viewr mirrors for parity but cannot yet act on.
function Toggle({ label, hint, checked, onChange, disabled }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className={`flex items-start justify-between gap-4 ${disabled ? 'opacity-40' : ''}`}>
      <div>
        <p className="text-sm font-medium text-yt-text">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-yt-text-muted">{hint}</p>}
      </div>
      <button
        onClick={() => { if (!disabled) onChange(!checked) }}
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${disabled ? 'cursor-not-allowed' : ''} ${checked ? 'bg-blue-600' : 'bg-yt-border'}`}
      >
        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${checked ? 'translate-x-6' : 'translate-x-1'}`} />
      </button>
    </div>
  )
}

function Select({ label, hint, value, options, onChange, disabled }: {
  label: string; hint?: string; value: string; options: { value: string; label: string }[]; onChange: (v: string) => void; disabled?: boolean
}) {
  return (
    <div className={`flex items-center justify-between gap-4 ${disabled ? 'opacity-40' : ''}`}>
      <div>
        <p className="text-sm font-medium text-yt-text">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-yt-text-muted">{hint}</p>}
      </div>
      <select
        value={value}
        onChange={e => onChange(e.target.value)}
        disabled={disabled}
        className={`shrink-0 rounded-lg border border-yt-border bg-yt-bg-input px-3 py-2 text-sm text-yt-text outline-none focus:border-blue-500 ${disabled ? 'cursor-not-allowed' : ''}`}
      >
        {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

function Stepper({ label, hint, value, min, max, suffix, onChange, disabled }: {
  label: string; hint?: string; value: number; min: number; max: number; suffix?: string; onChange: (v: number) => void; disabled?: boolean
}) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n))
  return (
    <div className={`flex items-center justify-between gap-4 ${disabled ? 'opacity-40' : ''}`}>
      <div>
        <p className="text-sm font-medium text-yt-text">{label}</p>
        {hint && <p className="mt-0.5 text-xs text-yt-text-muted">{hint}</p>}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button onClick={() => { if (!disabled) onChange(clamp(value - 1)) }} disabled={disabled}
          className={`flex h-8 w-8 items-center justify-center rounded-lg border border-yt-border text-yt-text hover:bg-yt-bg-hover ${disabled ? 'cursor-not-allowed' : ''}`}>−</button>
        <span className="w-12 text-center text-sm tabular-nums text-yt-text">{value}{suffix}</span>
        <button onClick={() => { if (!disabled) onChange(clamp(value + 1)) }} disabled={disabled}
          className={`flex h-8 w-8 items-center justify-center rounded-lg border border-yt-border text-yt-text hover:bg-yt-bg-hover ${disabled ? 'cursor-not-allowed' : ''}`}>+</button>
      </div>
    </div>
  )
}

function Chip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${
        active ? 'border-blue-500 bg-blue-600/20 text-yt-text' : 'border-yt-border text-yt-text-muted hover:bg-yt-bg-hover'
      }`}
    >
      {active && <Check size={14} className="text-blue-400" />}
      {label}
    </button>
  )
}
