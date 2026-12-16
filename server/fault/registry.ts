import type { PartInfo } from "../../shared/parts/types";
import type { Scenario } from "./types";
import { batteryShort, deadBank, fuelCellFailure, solarJam } from "./scenarios/power";
import { engineFailure, fuelLeak, stuckGimbal } from "./scenarios/propulsion";
import { antennaFailure, processFailure, radiatorJam, wheelFailure } from "./scenarios/systems";

/** Scenarios by id. Adding one is a new file plus one register() line (open/closed). */
export class ScenarioRegistry {
  private readonly byId = new Map<string, Scenario>();

  register(s: Scenario): this {
    this.byId.set(s.info.id, s);
    return this;
  }
  get(id: string): Scenario | undefined {
    return this.byId.get(id);
  }
  list(): Scenario[] {
    return [...this.byId.values()];
  }
  /** Scenarios that can run on a craft with these parts (each "part" parameter has a candidate). */
  applicable(parts: PartInfo[]): Scenario[] {
    return this.list().filter((s) => s.info.params.filter((p) => p.kind === "part").every((p) => s.candidates(parts, p.key).length > 0));
  }
}

export function defaultScenarios(): ScenarioRegistry {
  return new ScenarioRegistry()
    .register(batteryShort)
    .register(deadBank)
    .register(solarJam)
    .register(fuelCellFailure)
    .register(fuelLeak)
    .register(stuckGimbal)
    .register(engineFailure)
    .register(wheelFailure)
    .register(antennaFailure)
    .register(radiatorJam)
    .register(processFailure);
}
