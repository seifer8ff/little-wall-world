import { defineConfig } from 'vite'

/** Says which version of the page this is, so it can tell when there's a newer one. */
const build = Date.now().toString(36)

export default defineConfig({
  define: { __BUILD__: JSON.stringify(build) },
  base: './',
  build: { target: 'chrome100', assetsInlineLimit: 200_000 },
  plugins: [{ name: 'build-id', generateBundle() { this.emitFile({ type: 'asset', fileName: 'build.txt', source: build }) } }],
})
