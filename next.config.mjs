import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

// The app's version is its last commit: "sha|ISO date|subject". A copy downloaded from GitHub has no .git, but
// git fills version.txt in when it builds the zip (export-subst in .gitattributes); a clone asks git itself.
function appVersion() {
  try {
    const text = readFileSync('version.txt', 'utf8').trim();
    if (text && !text.includes('$Format')) return text;
  } catch { /* no file */ }
  try {
    // safe.directory: on the VM the checkout belongs to root while `next start` runs as the service user, and git
    // refuses a repository owned by someone else ("dubious ownership"); reading the last commit is harmless
    // no shell: it would read the | of the format as a pipe
    return execFileSync('git', ['-c', 'safe.directory=*', 'log', '-1', '--format=%H|%cI|%s'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

// Every URL under these folders is versioned: /videos and /effects carry ?v=ASSET_V (lottery page),
// and /brand and /fonts files get a new file name when their art changes. Production can therefore
// let browsers keep them for a year without revalidating; dev keeps the default so edits show at once.
const IMMUTABLE = 'public, max-age=31536000, immutable';
// /videos and /effects need a signed-in user, so only the browser (never a shared cache) may keep them.
const IMMUTABLE_PRIVATE = 'private, max-age=31536000, immutable';

// Browser-side protection for every page and API response. Everything the app loads comes from its own
// origin; Next.js injects inline bootstrap scripts, hence 'unsafe-inline' for scripts (no eval allowed).
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

const SECURITY_HEADERS = [
  { key: 'Content-Security-Policy', value: CSP },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-origin' },
  { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
];

/** @type {(phase: string) => import('next').NextConfig} */
export default function config(phase) {
  return {
    reactStrictMode: false,
    poweredByHeader: false,
    env: { LOTTERY_VERSION: appVersion() },
    // The proxy buffers every request body, and silently cuts one past this size: room for a video background.
    experimental: { proxyClientMaxBodySize: '81mb' },
    async redirects() {
      return [{ source: '/loterry', destination: '/lottery', permanent: false }];
    },
    async headers() {
      if (phase === PHASE_DEVELOPMENT_SERVER) return [];
      return [
        { source: '/:path*', headers: SECURITY_HEADERS },
        ...['brand', 'fonts'].map((dir) => ({ source: `/${dir}/:path*`, headers: [{ key: 'Cache-Control', value: IMMUTABLE }] })),
        ...['effects', 'backgrounds'].map((dir) => ({ source: `/${dir}/:path*`, headers: [{ key: 'Cache-Control', value: IMMUTABLE_PRIVATE }] })),
        // /videos: the posters here; the clips' route sets its own, since a stand-in of the other quality is not kept
        { source: '/videos/:file(.*\\.(?:jpg|png))', headers: [{ key: 'Cache-Control', value: IMMUTABLE_PRIVATE }] },
      ];
    },
  };
}
