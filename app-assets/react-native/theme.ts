// Viewr design tokens for React Native. Generated from the web app's design system.
// Icons: `npm i lucide-react-native`. Font: bundle Inter via expo-font / react-native.config.js.

export const viewrColors = {
  dark: {
    bg: '#0f0f0f',
    bgCard: '#181818',
    bgHover: '#272727',
    bgInput: '#121212',
    text: '#f1f1f1',
    textMuted: '#aaaaaa',
    border: '#3f3f3f',
  },
  light: {
    bg: '#ffffff',
    bgCard: '#f2f2f2',
    bgHover: '#e5e5e5',
    bgInput: '#f8f8f8',
    text: '#0f0f0f',
    textMuted: '#606060',
    border: '#e0e0e0',
  },
  accent: {
    default: '#3b82f6',
    pressed: '#2563eb',
    profileDefault: '#3ea6ff',
    live: '#ff0000',
    onAccent: '#ffffff',
    focusRing: '#ffffff',
  },
  status: {
    success: '#22c55e',
    warning: '#f59e0b',
    danger: '#f43f5e',
  },
  profilePalette: [
    '#3ea6ff', '#f43f5e', '#22c55e', '#f59e0b',
    '#a855f7', '#14b8a6', '#ec4899', '#64748b',
  ],
} as const

export const viewrBrand = {
  logoBackground: '#1e293b',
  logoGradient: ['#38bdf8', '#4f46e5'] as const, // sky -> indigo, top-left to bottom-right
  themeColor: '#0f0f0f',
}

export const viewrFont = {
  primary: 'Inter',
  fallback: 'Roboto, Arial, sans-serif',
}

export type ViewrScheme = 'dark' | 'light'
export const viewrTheme = (scheme: ViewrScheme = 'dark') => ({
  ...viewrColors[scheme],
  ...viewrColors.accent,
  status: viewrColors.status,
  profilePalette: viewrColors.profilePalette,
  brand: viewrBrand,
  font: viewrFont,
})
