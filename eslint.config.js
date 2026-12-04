import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

export default defineConfig([
  globalIgnores([
    'dist',
    'web/dist',
    'server/dist',
    'node_modules',
    'web/node_modules',
    'server/node_modules',
    'server/scripts',
    'scripts',
  ]),

  // =========================================================================
  // FRONTEND (React 19 + Vite + FSD v2.1) & SHARED CONTRACTS
  // =========================================================================
  {
    files: ['web/src/**/*.{ts,tsx}', 'shared/*.ts'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'warn',
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
  // FSD v2.1 Boundary Guard #1: Tầng features không được import từ pages hoặc import chéo feature khác
  {
    files: ['web/src/features/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@/pages/*', '@/pages/**', '../pages/*', '../../pages/*', '../../../pages/*'],
              message: 'FSD v2.1: Tầng features không được import từ tầng pages.',
            },
            {
              group: [
                '@/features/*',
                '@/features/**',
                '../admin/*',
                '../auth/*',
                '../cluster/*',
                '../directory/*',
                '../groups/*',
                '../monitor/*',
                '../operations/*',
                '../participants/*',
                '../stage/*',
                '../workspace/*',
                '../../admin/*',
                '../../auth/*',
                '../../cluster/*',
                '../../directory/*',
                '../../groups/*',
                '../../monitor/*',
                '../../operations/*',
                '../../participants/*',
                '../../stage/*',
                '../../workspace/*',
              ],
              message:
                'FSD v2.1: Cấm import chéo giữa các slice trong features/. Hãy ghép nối ở tầng pages/.',
            },
          ],
        },
      ],
    },
  },
  // FSD v2.1 Boundary Guard #2: Các tầng nền FE không được import ngược từ features/pages
  {
    files: [
      'web/src/components/**/*.{ts,tsx}',
      'web/src/hooks/**/*.{ts,tsx}',
      'web/src/context/**/*.{ts,tsx}',
      'web/src/services/**/*.{ts,tsx}',
      'web/src/utils/**/*.{ts,tsx}',
      'web/src/types/**/*.{ts,tsx}',
      'web/src/styles/**/*.{ts,tsx}',
    ],
    // Legacy 1-line re-export shims kept temporarily for backward compatibility after FSD migration
    ignores: [
      'web/src/components/AdminModalShell.tsx',
      'web/src/components/AppHeader.tsx',
      'web/src/components/ChangePasswordModal.tsx',
      'web/src/components/ClusterSidebar.tsx',
      'web/src/components/ClusterStatusFooter.tsx',
      'web/src/components/LoginScreen.tsx',
      'web/src/components/ParticipantGroupPanel.tsx',
      'web/src/components/RightStudioRail.tsx',
      'web/src/components/RoomWorkspace.tsx',
      'web/src/components/SlotStageView.tsx',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '@/features/*',
                '@/features/**',
                '@/pages/*',
                '@/pages/**',
                '../features/*',
                '../../features/*',
                '../../../features/*',
                '../pages/*',
                '../../pages/*',
                '../../../pages/*',
              ],
              message: 'FSD v2.1: Tầng nền không được import ngược từ features/ hoặc pages/.',
            },
          ],
        },
      ],
    },
  },

  // =========================================================================
  // BACKEND (Node.js ESM + Clean Architecture)
  // =========================================================================
  {
    files: ['server/src/**/*.ts', 'web/vite.config.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: {
      globals: globals.node,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
  // Clean Architecture Guard #1: domain/ không phụ thuộc application, http, infra hay store
  {
    files: ['server/src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../application/*', '../http/*', '../infra/*', '../store/*', '../services/*'],
              message: 'Clean Architecture: server/src/domain/ phải thuần nghiệp vụ, không import tầng ngoài.',
            },
          ],
        },
      ],
    },
  },
  // Clean Architecture Guard #2: application/ không phụ thuộc tầng transport (http)
  {
    files: ['server/src/application/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../http/*', '../../http/*'],
              message: 'Clean Architecture: server/src/application/ không được import từ tầng transport (http/).',
            },
          ],
        },
      ],
    },
  },
  // Clean Architecture Guard #3: http/routes không truy cập thẳng infra/ hay store/
  {
    files: ['server/src/http/routes/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../../infra/*', '../../store/*'],
              message: 'Clean Architecture: tầng http/routes không được import trực tiếp infra/ hoặc store/.',
            },
          ],
        },
      ],
    },
  },
]);
