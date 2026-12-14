import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { execFileSync } from 'node:child_process';

function resolveBuildId() {
  const fromEnvironment = process.env.VITE_BUILD_ID || process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA;
  if (fromEnvironment) return fromEnvironment.slice(0, 12);
  try { return execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], { encoding: 'utf8' }).trim(); }
  catch { return 'local-dev'; }
}

export default defineConfig({
  plugins: [react()],
  define: { __BUILD_ID__: JSON.stringify(resolveBuildId()) }
});
