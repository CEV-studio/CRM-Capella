import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

const config = {
  agentRules: false,
  devIndicators: false,
  turbopack: { root },
};

export default config;
