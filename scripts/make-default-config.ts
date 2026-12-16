/**
 * Writes config/default-ui.json from the factory layout (src/core/layout/builtin.ts).
 * Run with `npx tsx scripts/make-default-config.ts` to reset the project's default to the factory one.
 */
import { writeFileSync } from "node:fs";
import { BUILTIN_CONFIG } from "../src/core/layout/builtin";
import { sanitizeConfig } from "../shared/config/model";

const cfg = sanitizeConfig(BUILTIN_CONFIG);
writeFileSync("config/default-ui.json", `${JSON.stringify(cfg, null, 2)}\n`);
console.log(`config/default-ui.json: ${cfg.tabs.length} tabs, ${cfg.roles.length} roles`);
