// ESLint del frontend (npm run lint). Solo reglas que encuentran errores: el formato no se revisa aquí y los
// tipos ya los revisa tsc.
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["**/node_modules/", "dist*/", "reports/", "coverage/", ".stryker-tmp/", "playwright-report/", "test-results*/", "capturas/"],
  },
  { linterOptions: { reportUnusedDisableDirectives: "error" } },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-console": ["error", { allow: ["warn", "error"] }],
      // `_nombre` marca lo que se descarta a propósito.
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  {
    // useApiServer (src/test/msw.tsx) no es un hook de React; en Playwright, `use` entrega el fixture.
    files: ["**/*.test.{ts,tsx}", "src/test/**", "e2e*/**"],
    rules: { "react-hooks/rules-of-hooks": "off" },
  },
  {
    // Scripts de Node, que informan por consola.
    files: ["**/*.mjs", "e2e/**", "e2e-cp/**", "e2e-visual/**", "quality/**"],
    rules: { "no-console": "off" },
  },
);
