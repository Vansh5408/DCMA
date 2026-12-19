import { createBaseEslintConfig } from '@dcam/config/eslint';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

export default [
  ...nextVitals,
  ...nextTs,
  ...createBaseEslintConfig({
    tsconfigRootDir: import.meta.dirname,
  }),
];
