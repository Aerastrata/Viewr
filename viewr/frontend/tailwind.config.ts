import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Mapped from CSS variables — works for both dark and light mode
        yt: {
          bg:          'var(--yt-bg)',
          'bg-card':   'var(--yt-bg-card)',
          'bg-hover':  'var(--yt-bg-hover)',
          'bg-input':  'var(--yt-bg-input)',
          text:        'var(--yt-text)',
          'text-muted':'var(--yt-text-muted)',
          border:      'var(--yt-border)',
          accent:        '#3b82f6',
          'accent-dark': '#2563eb',
        },
      },
      fontFamily: {
        sans: ['Inter', 'Roboto', 'Arial', 'sans-serif'],
      },
      screens: {
        tv: '1280px',
      },
    },
  },
  plugins: [],
}

export default config
