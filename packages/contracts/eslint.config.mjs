import { createBaseEslintConfig } from '@dcam/config/eslint';

export default createBaseEslintConfig({
  tsconfigRootDir: import.meta.dirname,
});
