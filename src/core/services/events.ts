import type { SwitchboardKind } from "../../../shared/ops/roles";
import type { LinkState } from "../links/types";

/** What the services announce. Reactions that cross features are wired in app/wiring.ts. */
export interface AppEvents {
  /** This browser's role, or what it may do, changed. `role` is null with no ops hub or before joining. */
  "role.changed": { role: string | null; mayCommand: boolean };
  /** A part switch was worked, from any panel. */
  "part.action": { text: string; board?: SwitchboardKind; part?: string };
  "link.state": { id: string; state: LinkState };
}
