import js from '@eslint/js';
import tseslint from 'typescript-eslint';

function layerRules(forbidden) {
  return Object.entries(forbidden).map(([layer, above]) => ({
    files: [`src/${layer}/**/*.ts`],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: above.map((a) => ({
            regex: `(^|/)${a}/`,
            message: `'${layer}' must not import from the higher layer '${a}'.`,
          })),
        },
      ],
    },
  }));
}

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // Security: user text must never be parsed as HTML or code.
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Use h() / textContent; never parse user data as HTML.' },
        { property: 'outerHTML', message: 'Use h() / textContent.' },
        { property: 'insertAdjacentHTML', message: 'Use h() / textContent.' },
        { object: 'document', property: 'write', message: 'Not allowed.' },
      ],
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true, varsIgnorePattern: '^_', argsIgnorePattern: '^_' }],
    },
  },
  // Layering: a layer may import only from layers below it.
  // app > ui > services > storage > format > domain
  ...layerRules({
    domain: ['format', 'storage', 'services', 'ui', 'app'],
    format: ['storage', 'services', 'ui', 'app'],
    storage: ['services', 'ui', 'app'],
    services: ['ui', 'app'],
    ui: ['app'],
  }),
  {
    files: ['test/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', Buffer: 'readonly' } },
  },
  {
    // Playwright callbacks run inside the browser page.
    files: ['scripts/screenshot.mjs'],
    languageOptions: { globals: { document: 'readonly', innerHeight: 'readonly' } },
  },
);
