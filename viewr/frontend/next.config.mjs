/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  images: {
    // Thumbnails are already served through our own /api/image proxy
    // and avatars come straight from YouTube CDNs, so the Next optimizer adds no
    // value here — and it rejects local srcs carrying a query string. Disable it.
    unoptimized: true,
  },
  // The Flutter web client is served same-origin from public/app/ (built with
  // --base-href /app/). Its assets resolve directly from public/app/*; only the
  // entry needs a rewrite since Next doesn't index-serve a directory. Hash
  // routing means deep links (/app/#/watch/x) still hit /app and load the SPA.
  async rewrites() {
    return [
      { source: '/app', destination: '/app/index.html' },
      { source: '/app/', destination: '/app/index.html' },
    ]
  },
}

export default nextConfig
