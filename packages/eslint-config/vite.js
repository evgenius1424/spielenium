import globals from "globals";
import reactRefresh from "eslint-plugin-react-refresh";

import { config as reactConfig } from "./react-internal.js";

export const viteConfig = [
  ...reactConfig,
  { ignores: ["dist*/**", "playwright-report/**", "test-results/**"] },
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    plugins: { "react-refresh": reactRefresh },
    rules: {
      "react-refresh/only-export-components": [
        "warn",
        { allowConstantExport: true },
      ],
    },
  },
];
