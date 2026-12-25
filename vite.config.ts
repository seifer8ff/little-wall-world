import { defineConfig } from 'vite'
// @ts-expect-error plain JS helper
import { generate } from './tools/gen-modules.mjs'

/** Says which version of the page this is, so it can tell when there's a newer one. */
const build = Date.now().toString(36)

export default defineConfig({
  define: { __BUILD__: JSON.stringify(build) },
  base: './',
  build: { target: 'chrome100', assetsInlineLimit: 200_000, rollupOptions: { input: ['index.html', 'family.html', 'wonders.html'] } },
  plugins: [
    { name: 'build-id', generateBundle() { this.emitFile({ type: 'asset', fileName: 'build.txt', source: build }) } },
    {
      name: 'module-list',
      configureServer(server) {
        for (const e of ['add', 'unlink'] as const)
          server.watcher.on(e, (f) => /src[\\/](systems|behaviors|events)[\\/]/.test(f) && generate())
      },
    },
  ],
})
