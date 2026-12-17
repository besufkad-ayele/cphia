import type { NextConfig } from "next";

/** Long-lived browser cache for hashed/static public brand assets. */
const STATIC_CACHE = "public, max-age=31536000, immutable";

const nextConfig: NextConfig = {
  typedRoutes: true,
  poweredByHeader: false,
  serverExternalPackages: ['exceljs'],
  transpilePackages: ['heic2any'],
  // LAN / phone testing: without this, Next blocks HMR + RSC on non-localhost hosts
  // and the browser falls back to full page reloads (looks like an endless refresh loop).
  allowedDevOrigins: [
    '127.0.0.1',
    'localhost',
    // Current / recent LAN addresses used for phone + cross-device testing
    '10.66.6.179',
    '10.39.137.120',
    '172.18.200.101',
    ...(process.env.ALLOWED_DEV_ORIGINS?.split(',').map((h) => h.trim()).filter(Boolean) ?? []),
  ],
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(self), microphone=(self)' },
          { key: 'Content-Security-Policy', value: "base-uri 'self'; frame-ancestors 'self'; object-src 'none'" },
          ...(process.env.NODE_ENV === 'production'
            ? [{ key: 'Strict-Transport-Security', value: 'max-age=31536000' }]
            : []),
        ],
      },
      {
        source: '/api/:path*',
        headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
      },
      {
        source: '/:file(cphia-2026-logo|cphia-africa-logo|cphia-logo|hero).:ext(png|jpg|jpeg|webp|svg|gif)',
        headers: [{ key: 'Cache-Control', value: STATIC_CACHE }],
      },
      {
        source: '/animation/:path*',
        headers: [{ key: 'Cache-Control', value: STATIC_CACHE }],
      },
      {
        source: '/vendor/:path*',
        headers: [{ key: 'Cache-Control', value: STATIC_CACHE }],
      },
      {
        source: '/:path*.:ext(woff2|woff|ttf|otf)',
        headers: [{ key: 'Cache-Control', value: STATIC_CACHE }],
      },
    ];
  },
};

export default nextConfig;
