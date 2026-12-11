import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Base path: '/' in dev; '/crash-game/' for production builds, because the
// site is deployed to the GitHub Pages project sub-path
// https://darklight01.github.io/crash-game/. Defaulting the production base
// here (instead of relying only on the workflow's VITE_BASE env var) means a
// plain `npm run build` also emits correct /crash-game/assets/... URLs —
// with base '/', asset links 404 under the sub-path and the page is blank.
// An explicit VITE_BASE still wins when set.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: process.env.VITE_BASE || (mode === 'production' ? '/crash-game/' : '/'),
}));
