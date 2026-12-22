import ts from 'typescript-eslint';

export default [
  ...ts.configs.recommended,
  {
    files: ['src/**/*.ts'],
    rules: {
      'no-debugger': 'error',
      'no-duplicate-imports': 'error',
      'no-unreachable': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
];
