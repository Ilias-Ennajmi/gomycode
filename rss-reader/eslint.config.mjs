import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTypescript,
  {
    // These came with Next 16's preset and check code for the React Compiler, which this app
    // doesn't use. The rules of hooks themselves stay on.
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "off",
      "react-hooks/immutability": "off",
      "react-hooks/purity": "off",
      // Signing out, a dead session and "start over" reload the page on purpose: nothing of
      // the old one may stay in memory.
      "@next/next/no-location-assign-relative-destination": "off",
    },
  },
  {
    ignores: [".next*/**", "android/**", "public/sw.js", "playwright-report/**", "test-results/**"],
  },
];

export default config;
