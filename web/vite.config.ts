import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const BACKEND_TARGET = process.env.VITE_BACKEND_URL || 'http://127.0.0.1:8080';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@contracts': fileURLToPath(new URL('../shared', import.meta.url)),
    },
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
    fs: { allow: [fileURLToPath(new URL('..', import.meta.url))] },
    proxy: {
      '/api': { target: BACKEND_TARGET, changeOrigin: false },
      '/ws': { target: BACKEND_TARGET.replace(/^http/, 'ws'), ws: true, changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: process.env.VITE_SOURCEMAP === 'true',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return 'vendor-react';
          }
          if (/[\\/]node_modules[\\/](i18next|react-i18next)[\\/]/.test(id)) {
            return 'vendor-i18n';
          }
          if (/[\\/]node_modules[\\/]lucide-react[\\/]/.test(id)) {
            return 'vendor-icons';
          }
          if (/[\\/]node_modules[\\/](zustand|@tanstack[\\/]react-query)[\\/]/.test(id)) {
            return 'vendor-state';
          }
          if (/[\\/]src[\\/]i18n[\\/]locales[\\/]vi[\\/]/.test(id)) {
            return 'i18n-vi';
          }
          if (/[\\/]src[\\/]i18n[\\/]locales[\\/]en[\\/]/.test(id)) {
            return 'i18n-en';
          }
          return undefined;
        },
      },
    },
  },
});
