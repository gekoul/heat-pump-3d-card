import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.test.ts'],
    // Worker processes timed out starting while the machine renders WebGL / runs Blender; threads + a
    // small pool are far more reliable here and still fast.
    pool: 'threads',
    maxWorkers: 2,
    teardownTimeout: 20000,
  },
});
