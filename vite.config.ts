import { defineConfig } from 'vite'
// @ts-expect-error plain JS helper
import { generate } from './tools/gen-modules.mjs'

export default defineConfig({
  base: './',
  build: { target: 'chrome100', assetsInlineLimit: 200_000, rollupOptions: { input: ['index.html', 'family.html', 'wonders.html'] } },
  plugins: [
    {
      name: 'module-list',
      configureServer(server) {
        for (const e of ['add', 'unlink'] as const)
          server.watcher.on(e, (f) => /src[\\/](systems|behaviors|events)[\\/]/.test(f) && generate())
      },
    },
  ],
})
