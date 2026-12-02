import { defineConfig, configDefaults } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const git = (...args: string[]): string =>
  execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/**
 * Short commit for the footer's build stamp. Falls back to the CI-provided SHA
 * (GitHub Actions checkouts are shallow but do carry `GITHUB_SHA`) and finally
 * to a placeholder, so a tarball build with no git available still succeeds.
 */
function buildCommit(): string {
  try {
    return `${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? '-dirty' : ''}`;
  } catch {
    return process.env.GITHUB_SHA?.slice(0, 7) ?? 'unknown';
  }
}

function appVersion(): string {
  try {
    const pkg: unknown = JSON.parse(readFileSync(resolve(process.cwd(), 'package.json'), 'utf8'));
    const version = (pkg as { version?: unknown }).version;
    return typeof version === 'string' ? version : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/**
 * GitHub Pages has no SPA rewrite, so unknown deep links (and the OAuth
 * `/auth` callback) would 404. Publishing an identical 404.html makes Pages
 * serve the app for any path; the router + basename then resolve the route.
 */
function spaFallback() {
  return {
    name: 'spa-404-fallback',
    closeBundle() {
      const index = resolve(process.cwd(), 'dist/index.html');
      if (existsSync(index)) copyFileSync(index, resolve(process.cwd(), 'dist/404.html'));
    },
  };
}

// Production-only: the dev server needs a ws: HMR socket that this policy blocks.
// font-src covers Carbon's IBM Plex CDN; the bootstrapcdn entries cover the
// Font Awesome stylesheet EasyMDE loads for its toolbar icons.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "img-src 'self' https: data: blob:",
  'media-src https: data: blob:',
  'connect-src https: wss:',
  "style-src 'self' 'unsafe-inline' https://maxcdn.bootstrapcdn.com",
  "font-src 'self' data: https://1.www.s81c.com https://maxcdn.bootstrapcdn.com",
  "script-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ');

function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY },
        injectTo: 'head-prepend',
      },
    ],
  };
}

export default defineConfig(({ mode }) => {
  // index.html's %VITE_APP_NAME% must always resolve, or builds without a
  // .env (CI, self-hosters) ship an empty <title>. Default it here; an env
  // file or CI variable still takes precedence.
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  process.env.VITE_APP_NAME = env.VITE_APP_NAME || 'mastoforum';

  return {
    // Project pages serve under /<repo>/. Set VITE_BASE at build time (the deploy
    // workflow derives it from the repo name); defaults to '/' for dev and root.
    base: process.env.VITE_BASE || '/',
    plugins: [react(), spaFallback(), contentSecurityPolicy()],
    // Baked in at build time and surfaced in the footer, so a deployed page can
    // be tied back to the exact commit it was built from.
    // Separate vendor chunks so an app change does not bust the Carbon or editor cache,
    // and the lazy Markdown editor stays out of the first load.
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'vendor-carbon', test: /node_modules[\\/](@carbon|@ibm)[\\/]/ },
              { name: 'vendor-editor', test: /node_modules[\\/](easymde|codemirror|codemirror-spell-checker|marked)[\\/]/ },
              { name: 'vendor-masto', test: /node_modules[\\/]masto[\\/]/ },
              { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|react-router|scheduler|@tanstack)[\\/]/ },
            ],
          },
        },
      },
    },
    define: {
      __APP_VERSION__: JSON.stringify(appVersion()),
      __BUILD_COMMIT__: JSON.stringify(buildCommit()),
      __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    },
    test: {
      environment: 'jsdom',
      globals: true,
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      // Playwright specs in e2e/ run under their own toolchain, not Vitest.
      exclude: [...configDefaults.exclude, 'e2e/**'],
    },
  };
});
