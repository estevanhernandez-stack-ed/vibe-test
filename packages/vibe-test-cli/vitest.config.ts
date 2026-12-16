import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 30_000,
    // Two files start `npx c8`. On an empty cache, parallel npx installs of one
    // package break each other.
    fileParallelism: false,
  },
});
