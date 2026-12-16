import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.mjs'],
    // Vitest parallelises within a single process via worker threads.
    // 4 threads is a good fit for ubuntu-latest runners (4 cores) and
    // stays well-bounded on dev laptops. useAtomics is a small perf win
    // for thread-pool comms.
    pool: 'threads',
    poolOptions: {
      threads: {
        maxThreads: 4,
        useAtomics: true,
      },
    },
    passWithNoTests: false,
    // 5s per test — anything longer is almost certainly a hang we want
    // to surface fast on CI. Bump locally per-test if a real case needs it.
    testTimeout: 5000,
    reporters: ['default'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary'],
      // No thresholds yet — we'll tighten once the suite stabilises.
    },
  },
});
