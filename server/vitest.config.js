// Vitest – unit tests of the server (docs/testing-guide.md). Tests live in tests/**/*.spec.js; the old node:test files
// in src/**/*.test.js still run with `npm run test:legacy` until their owners move them.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: { '@src': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.spec.js'],
    fileParallelism: false, // one local test database for every file
    testTimeout: 20000,
    hookTimeout: 30000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js'],
      exclude: ['src/**/*.test.js', 'src/testing/**'],
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
    },
  },
});
