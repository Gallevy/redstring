import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outDir: 'dist',
  // `platform: 'browser'` would otherwise emit `.js`; the package's `exports`
  // name `.mjs` so the format never depends on the consumer's resolution.
  outExtensions: () => ({ js: '.mjs', dts: '.d.mts' }),
  clean: true,
  sourcemap: true,
  dts: true,
});
