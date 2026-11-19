// SPDX-License-Identifier: EPL-2.0
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'packages/*/src/**/*.test.{ts,tsx}',
      'models/**/*.test.ts',
      'apps/*/src/**/*.test.{ts,tsx}',
    ],
  },
});
