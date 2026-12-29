import { execSync } from 'node:child_process';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

function resolveAppVersion(): string {
  let sha = 'dev';
  let commitCount = '0';
  try {
    sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
    commitCount = execSync('git rev-list --count HEAD', {
      encoding: 'utf8',
    }).trim();
  } catch {
    sha = process.env.GITHUB_SHA?.slice(0, 7) ?? 'local';
  }
  const taipeiTime = new Intl.DateTimeFormat('zh-TW', {
    timeZone: 'Asia/Taipei',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date());
  return `v1.${commitCount} · ${sha} · ${taipeiTime}`;
}

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? '/GhostVote/',
  define: {
    __APP_VERSION__: JSON.stringify(resolveAppVersion()),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'icon.svg',
        'apple-touch-icon.png',
        'pwa-192x192.png',
        'pwa-512x512.png',
      ],
      manifest: {
        name: 'GhostVote — 即時匿名投票與開票分析',
        short_name: 'GhostVote',
        description: '免註冊多輪多子題即時匿名投票與現場開票分析系統',
        theme_color: '#131312',
        background_color: '#131312',
        display: 'standalone',
        orientation: 'any',
        scope: './',
        start_url: './#/admin',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
