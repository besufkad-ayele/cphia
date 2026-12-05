import type { NextConfig } from "next";

/** Long-lived browser cache for hashed/static public brand assets. */
const STATIC_CACHE = "public, max-age=31536000, immutable";

const nextConfig: NextConfig = {
  typedRoutes: true,
  transpilePackages: ['heic2any'],
  // LAN / phone testing: without this, Next blocks RSC completion on non-localhost hosts
  // so the public home stays on the loading skeleton and Status/Register never become clickable.
  allowedDevOrigins: ['172.18.200.101', '127.0.0.1'],
  async headers() {
    return [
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
