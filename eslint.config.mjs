import { defineConfig, globalIgnores } from "eslint/config";
import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import jsxA11y from "eslint-plugin-jsx-a11y";

export default defineConfig([
  globalIgnores([
    "web/**",
    ".next/**",
    "node_modules/**",
    "study-malawi/**",
    "studymw-auth-next/**",
    "next-env.d.ts",
  ]),
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    // next/core-web-vitals already registers jsx-a11y; enable the full
    // recommended rule set without redefining the plugin.
    rules: {
      ...jsxA11y.flatConfigs.recommended.rules,
      "react-hooks/exhaustive-deps": "warn",
      // A static export must hydrate client-only state (window, storage,
      // first fetch) from mount effects; these are intentional, not cascades.
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  {
    files: ["scripts/**/*.mjs", "test/**/*.mjs", "server.js", "eslint.config.mjs"],
    rules: {
      "@next/next/no-html-link-for-pages": "off",
      "react-hooks/exhaustive-deps": "off",
      "@typescript-eslint/no-require-imports": "off",
    },
  },
]);
