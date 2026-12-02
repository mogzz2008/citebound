import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    pool: 'threads',
    fileParallelism: false,
    testTimeout: 20000,
    coverage: { provider: 'v8', include: ['src/core/**', 'src/tools/**'] },
  },
});
