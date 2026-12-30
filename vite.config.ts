import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Content-Security-Policy, written into the built HTML so it holds on any static host.
 * `connect-src 'self'` is the privacy guarantee: the browser refuses to send anything to
 * another origin. That includes MediaPipe, whose runtime tries to post usage statistics to
 * Google once a minute. 'wasm-unsafe-eval' permits compiling WebAssembly, not eval().
 */
export const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:", // blob: see src/capture/tracker.ts
  "base-uri 'none'",
  "form-action 'none'",
].join('; ')

const csp: Plugin = {
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
}

export default defineConfig({
  base: './', // works at a domain root and under a sub-path such as GitHub Pages
  plugins: [react(), csp],
  worker: { format: 'es' }, // same kind of worker in development and production
  build: { target: 'es2022' },
  test: { include: ['tests/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0])
