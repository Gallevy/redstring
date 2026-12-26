import { playwright } from '@vitest/browser-playwright';
import { configDefaults, defineConfig } from 'vitest/config';

// Agent tooling checks the whole repo out into nested working copies. Without
// this, vitest would run their stale copies of the suite too.
const exclude = [...configDefaults.exclude, '**/.claude/**'];

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.test.ts'],
          exclude,
        },
      },
      {
        // The renderer needs a real WebGL2 context, so these run in the
        // installed Chrome instead of a DOM emulation. SwiftShader stands in
        // for the GPU on machines without one, such as CI runners.
        test: {
          name: 'browser',
          include: ['tests/browser/**/*.test.ts'],
          exclude,
          browser: {
            enabled: true,
            headless: true,
            screenshotFailures: false,
            provider: playwright({
              launchOptions: {
                channel: 'chrome',
                args: ['--enable-unsafe-swiftshader'],
              },
            }),
            instances: [{ browser: 'chromium' }],
          },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      reporter: ['text', 'lcov', 'json-summary', 'json'],
    },
  },
});
