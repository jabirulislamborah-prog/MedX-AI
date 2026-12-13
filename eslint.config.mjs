import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Capacitor native projects and generated mobile assets are not web app code.
    "ios/**",
    "android/**",
    "mobile/**",
    "assets/**",
    "capacitor.config.ts",
    "public/sw.js",
    "scripts/**",
  ]),
]);

export default eslintConfig;
