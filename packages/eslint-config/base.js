import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export const ignores = {
  ignores: [
    'dist/**',
    '.next/**',
    'coverage/**',
    'jest*.config.js',
    'next-env.d.ts',
    'src/generated/**',
  ],
};

export const rules = {
  rules: {
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    '@typescript-eslint/consistent-type-definitions': ['error', 'interface'],
  },
};

/** These need types. They find work that nobody waits for, whose errors would be lost. */
export const promises = {
  files: ['**/*.ts', '**/*.tsx'],
  ignores: ['*.config.ts'],
  languageOptions: { parserOptions: { projectService: true } },
  rules: {
    '@typescript-eslint/no-floating-promises': 'error',
    '@typescript-eslint/await-thenable': 'error',
    // Passing an async function where the result is ignored is how React handles events.
    '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: false }],
  },
};

export default tseslint.config(
  ignores,
  js.configs.recommended,
  tseslint.configs.recommended,
  rules,
  promises,
);
