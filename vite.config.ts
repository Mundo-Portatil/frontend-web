import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep the modern-browser baseline explicit; TypeScript's target does not polyfill APIs.
  build: { target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'] },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/setupTests.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    css: false,
  },
});
