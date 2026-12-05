import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.tsx"],
    languageOptions: { globals: { require: "readonly" } },
    rules: {
      "@typescript-eslint/no-require-imports": [
        "error",
        { allow: ["\\.png$"] },
      ],
    },
  },
];
