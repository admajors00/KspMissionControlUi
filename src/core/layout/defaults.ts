import bundled from "../../../config/default-ui.json";
import { BUILTIN_CONFIG } from "./builtin";
import { type UiConfig, sanitizeConfig } from "../../../shared/config/model";

/**
 * The project's default configuration, as bundled into this build from config/default-ui.json. The dev server
 * also serves the file live (GET /__config/default), so a default saved on the game PC reaches every browser
 * without a rebuild; see LayoutStore.loadServerDefault.
 */
function load(): UiConfig {
  try {
    return sanitizeConfig(bundled);
  } catch {
    return sanitizeConfig(BUILTIN_CONFIG);
  }
}

export const DEFAULT_CONFIG: UiConfig = load();
