import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default [
  { ignores: ['dist', 'node_modules'] },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module'
      }
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-unused-vars': ['warn', {
        argsIgnorePattern: '^_|^Icon$',
        varsIgnorePattern: '^[A-Z_]',
        caughtErrors: 'none'
      }],
      'no-empty': ['warn', { allowEmptyCatch: true }]
    }
  },
  {
    files: ['src/context/**/*.jsx', 'src/components/common/ToastProvider.jsx', 'src/components/common/ConfirmModal.jsx'],
    rules: {
      'react-refresh/only-export-components': 'off'
    }
  },
  {
    files: ['vite.config.js', '*.config.js'],
    languageOptions: {
      globals: globals.node
    }
  }
];
