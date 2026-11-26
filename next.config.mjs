/* Security headers sent with every page.
   - frame-ancestors / X-Frame-Options: nobody can embed the site (or /admin) in their own page (clickjacking).
   - The Content-Security-Policy only lets the page talk to itself, Google Fonts and this project's Supabase.
     'unsafe-inline' scripts/styles are needed by Next.js itself (its hydration scripts and the site's inline styles);
     'unsafe-eval' and websockets are added only in development.                                                */
const isDev = process.env.NODE_ENV !== 'production';

let supabase = 'https://*.supabase.co';
let supabaseWs = 'wss://*.supabase.co';
try {
  const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || '');
  supabase = u.origin; supabaseWs = 'wss://' + u.host;
} catch { /* fall back to the wildcard above */ }

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  `media-src 'self' blob: ${supabase}`,                 // customer review videos come from this project's storage
  `connect-src 'self' ${supabase} ${supabaseWs}${isDev ? ' ws: http://localhost:*' : ''}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

/** @type {import('next').NextConfig} */
export default {
  reactStrictMode: true,
  poweredByHeader: false,                      // do not advertise "X-Powered-By: Next.js"
  /* Photos and logos are resized per device and sent as AVIF/WebP, then cached for a month. */
  images: { formats: ['image/avif', 'image/webp'], minimumCacheTTL: 60 * 60 * 24 * 30 },
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'Content-Security-Policy', value: csp },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
        { key: 'Strict-Transport-Security', value: 'max-age=15552000' },
      ],
    }];
  },
};
