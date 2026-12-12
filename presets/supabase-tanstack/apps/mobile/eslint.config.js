const { defineConfig, globalIgnores } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  globalIgnores(["dist/*", ".expo/*"]),
  {
    rules: {
      // Code built from strings is how injected input becomes execution.
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      // User content is rendered as Text and Image only; nothing turns it into HTML or a web page.
      "no-restricted-imports": [
        "error",
        {
          paths: ["react-native-webview", "react-native-render-html"].map((name) => ({
            name,
            message: "Do not render HTML; show user content as Text and Image.",
          })),
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
          message: "Do not render HTML; show user content as Text and Image.",
        },
      ],
    },
  },
]);
