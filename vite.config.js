import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Base path: '/' locally; the GitHub Pages workflow sets VITE_BASE=/crash-game/.
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE || '/',
});
