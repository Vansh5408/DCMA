import { createBaseEslintConfig } from '@dcam/config/eslint';

export default [
  {
    ignores: ['src/generated/**'],
  },
  ...createBaseEslintConfig({
    tsconfigRootDir: import.meta.dirname,
  }),
  {
    rules: {
      // NestJS DI relies on emitDecoratorMetadata runtime class references;
      // forcing `import type` on injected services breaks DI metadata emission.
      '@typescript-eslint/consistent-type-imports': 'off',
    },
  },
];
