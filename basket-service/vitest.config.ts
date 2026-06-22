import { defineConfig, type Plugin } from "vitest/config";

/**
 * The source uses explicit `.js` extensions in relative imports (required for
 * Node ESM / tsx at runtime). Vite/Vitest resolve against the real `.ts` files,
 * so strip the trailing `.js` and let Vite's extension resolution find them.
 */
const jsToTs: Plugin = {
  name: "js-to-ts",
  enforce: "pre",
  async resolveId(source, importer) {
    if (importer && source.startsWith(".") && source.endsWith(".js")) {
      const resolved = await this.resolve(source.slice(0, -3), importer, { skipSelf: true });
      if (resolved) return resolved;
    }
    return null;
  },
};

export default defineConfig({
  plugins: [jsToTs],
  test: {
    include: ["test/**/*.test.ts"],
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
