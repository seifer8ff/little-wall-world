import { defineConfig } from 'vite'

// The rules of the world on their own, with nothing to draw it. They're published beside the page, so that the
// next version can first carry the world up to the present by the rules everyone has been watching it by.
export default defineConfig({
  publicDir: false,
  build: { emptyOutDir: false, minify: false, target: 'es2022', lib: { entry: 'src/city/real.ts', formats: ['es'], fileName: () => 'rules.mjs' } },
})
