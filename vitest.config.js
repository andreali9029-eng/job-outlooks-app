import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Test-only config: keeps the PWA plugin out of the test run.
export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.js'],
    include: ['tests/**/*.test.{js,jsx}'],
  },
})
