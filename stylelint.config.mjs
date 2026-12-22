/**
 * CSS lint (M1.7). One rule matters here: colours are tokens. Every colour
 * literal lives in packages/ui/src/tokens/ (UI_UX §6); components, pages and
 * modules use var(--...) only.
 */
const COLOUR_FUNCTIONS = ["rgb", "rgba", "hsl", "hsla", "hwb", "lab", "lch", "oklab", "oklch", "color"];

/** @type {import("stylelint").Config} */
const config = {
  ignoreFiles: ["**/node_modules/**", "**/.next/**", "**/test-results/**", "**/playwright-report/**"],
  rules: {
    "color-no-hex": true,
    "color-named": "never",
    "function-disallowed-list": COLOUR_FUNCTIONS,
    "color-no-invalid-hex": true,
    "declaration-block-no-duplicate-properties": [true, { ignore: ["consecutive-duplicates-with-different-values"] }],
    "no-invalid-double-slash-comments": true,
    "property-no-unknown": true,
  },
  overrides: [
    {
      files: ["packages/ui/src/tokens/**/*.css"],
      rules: {
        "color-no-hex": null,
        "color-named": null,
        "function-disallowed-list": null,
      },
    },
  ],
};

export default config;
