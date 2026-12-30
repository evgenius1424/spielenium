import pluginNext from "@next/eslint-plugin-next";
import pluginReactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

import { config as baseConfig } from "./base.js";

export const nextJsConfig = [
  ...baseConfig,
  { ignores: [".next/**", "next-env.d.ts"] },
  { languageOptions: { globals: { ...globals.browser, ...globals.node } } },
  {
    plugins: { "@next/next": pluginNext, "react-hooks": pluginReactHooks },
    rules: {
      ...pluginNext.configs.recommended.rules,
      ...pluginNext.configs["core-web-vitals"].rules,
      ...pluginReactHooks.configs.recommended.rules,
    },
  },
];
