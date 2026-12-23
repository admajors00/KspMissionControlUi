import { createStore } from "zustand/vanilla";
import { defineService } from "../../app/services";
import { NO_TRAIL, type Trail, type TrailPoint, extendTrail } from "./groundMap";

/** The path the followed craft has flown over its body, recorded while a ground track map is open. */
export class FlightTrail {
  readonly store = createStore<Trail>(() => NO_TRAIL);

  /** The craft is here now. `key` names the craft and body (see `extendTrail`). */
  add(key: string, p: TrailPoint): void {
    const now = this.store.getState();
    const next = extendTrail(now, key, p);
    if (next !== now) this.store.setState(next, true);
  }

  clear(): void {
    this.store.setState(NO_TRAIL, true);
  }
}

export const flightTrail = defineService(() => new FlightTrail());
