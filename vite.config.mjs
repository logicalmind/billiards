import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

export default defineConfig({
  // Keep the static build portable between a root site and a Pages project URL.
  base: './',
  build: {
    // This app has one synchronous entry and doesn't need a preload polyfill.
    modulePreload: false,
    license: { fileName: 'THIRD_PARTY_LICENSES.txt' },
  },
  plugins: [{
    name: 'project-license',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'LICENSE.txt',
        source: readFileSync(new URL('./LICENSE', import.meta.url), 'utf8'),
      });
    },
  }],
});
