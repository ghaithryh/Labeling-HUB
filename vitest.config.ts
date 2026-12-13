import { defineConfig } from 'vitest/config';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __SINGLE_FILE__: 'false' },
  test: { environment: 'node', include: ['tests/**/*.test.ts'], testTimeout: 20000 },
});
