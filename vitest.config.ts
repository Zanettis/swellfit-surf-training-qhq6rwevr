/// <reference types="vitest" />
import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  test: {
    environment: 'jsdom',
    // jsdom only exposes localStorage on a real origin; without a url the
    // storage tests die with "Cannot read properties of undefined".
    environmentOptions: { jsdom: { url: 'http://localhost' } },
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    // Tests live OUTSIDE src/ on purpose: tsconfig.app.json only includes
    // src/, so the Skip build's typecheck never sees vitest types (which the
    // blocked package.json cannot provide). tests/** is already excluded from
    // the linter and from the project context.
    include: ['tests/**/*.test.{ts,tsx}'],
  },
})
