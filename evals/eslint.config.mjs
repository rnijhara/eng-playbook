import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';

const focusedOrSkippedTests = ['test', 'describe', 'it'].flatMap(object =>
  ['only', 'skip'].map(property => ({ object, property, message: 'Run every test.' })));

export default defineConfig([
  globalIgnores(['reports/', 'node_modules/', '.promptfoo/']),
  {
    files: ['**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    rules: {
      'no-unused-vars': 'error',
      'no-restricted-properties': ['error', ...focusedOrSkippedTests],
    },
  },
]);
