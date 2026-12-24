import tseslint from 'typescript-eslint';
import tailwind from 'eslint-plugin-better-tailwindcss';

export default [
  {
    files: ['**/*.{jsx,tsx}'],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'better-tailwindcss': tailwind },
    settings: { 'better-tailwindcss': { entryPoint: '<entry の CSS>' } },
    rules: { 'better-tailwindcss/no-restricted-classes': ['error', { restrict: ['<止めるクラスの一覧>'] }] },
  },
];
