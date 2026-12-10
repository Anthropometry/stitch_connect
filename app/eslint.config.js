import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

export default tseslint.config(
  // reference/ is the dev-only harness around the legacy prototype (AD-39): not app code.
  { ignores: ['dist', 'dev-dist', 'coverage', '.wrangler', 'node_modules', 'supabase/.temp', 'reference', 'public/models', 'src/lib/anthro'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // SEC-51: never render raw HTML.
      'no-restricted-syntax': [
        'error',
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: 'Raw HTML is not allowed (SECURITY_SPEC SEC-51).',
        },
      ],
    },
  },
  {
    files: ['worker/**/*.ts'],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    files: ['supabase/**/*.ts', '*.config.{js,ts}', 'scripts/**/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // M3b: push handlers loaded by the generated service worker.
    files: ['public/push-sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
  {
    // SEC-81: never log personal data. Console is off in app and Worker code.
    files: ['src/**/*.{ts,tsx}', 'worker/**/*.ts'],
    ignores: ['**/*.test.{ts,tsx}'],
    rules: { 'no-console': 'error' },
  },
)
