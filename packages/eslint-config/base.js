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

export default tseslint.config(
  ignores,
  js.configs.recommended,
  tseslint.configs.recommended,
  rules,
);
