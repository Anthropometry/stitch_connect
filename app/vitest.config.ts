import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'src/lib/anthro/test/*.test.js', 'worker/**/*.test.ts', 'supabase/tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/lib/**/*.ts', 'src/i18n/**/*.{ts,tsx}', 'worker/**/*.ts'],
      // Real network connectors (Supabase, Turnstile, Meta) are exercised by integration tests
      // against local Supabase (TEST_STRATEGY §1), not unit tests; test fakes are not app code.
      exclude: ['**/*.test.{ts,tsx}', 'worker/test/**', 'worker/lib/supabase.ts', 'src/lib/supabase.ts'],
      thresholds: { lines: 80, functions: 80, branches: 80, statements: 80 },
      reporter: ['text', 'json-summary'],
    },
  },
})
