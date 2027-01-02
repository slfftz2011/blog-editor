import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// 版本号单一真源：package.json；tag 构建时必须与之一致，防止发版版本漂移
const pkgVersion = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version
const tagVersion = (process.env.GITHUB_REF_NAME || '').replace(/^(android-)?v/, '')
if (/^\d+\.\d+\.\d+/.test(tagVersion) && tagVersion !== pkgVersion) {
  throw new Error(`版本不一致：tag=${tagVersion}，package.json=${pkgVersion}，请先同步 package.json 后再发布`)
}

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png'],
      manifest: {
        name: 'BlogEditor',
        short_name: 'BlogEditor',
        description: '移动端 Hexo 博客编辑器',
        theme_color: '#3b82f6',
        background_color: '#ffffff',
        display: 'standalone',
        icons: [
          {
            src: 'pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable'
          }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg}'],
        // 依赖含 KaTeX/Mermaid/yaml 等，主包可能超过 Workbox 默认 2MiB 上限
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            // P2-13: 构建状态/耗时要求实时，绕过缓存直接请求
            urlPattern: /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/actions\/runs/i,
            method: 'GET',
            handler: 'NetworkOnly'
          },
          {
            // P2-13: 仅缓存 GET，且将 GitHub API 缓存从 1 天缩短到 5 分钟，
            // 避免切换仓库或他人提交后读到过期列表 / 旧 SHA；弱网 5 秒后回退缓存
            urlPattern: /^https:\/\/api\.github\.com\/.*/i,
            method: 'GET',
            handler: 'NetworkFirst',
            options: {
              cacheName: 'github-api-cache',
              networkTimeoutSeconds: 5,
              expiration: {
                maxEntries: 50,
                maxAgeSeconds: 60 * 5
              },
              cacheableResponse: { statuses: [0, 200] }
            }
          }
        ]
      }
    })
  ],
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(/^\d+\.\d+\.\d+/.test(tagVersion) ? tagVersion : pkgVersion),
  },
})