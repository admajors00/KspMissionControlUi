import { describe, expect, it } from "vitest";
import { camerasOnCraft } from "./craftFilter";
import type { FeedCamera } from "./types";

const cam = (source: "jrti" | "telemachus", name: string): FeedCamera => ({
  key: `${source}:${name}`,
  source,
  name,
  type: "",
  kind: source === "jrti" ? "stream" : "snapshot",
  snapshotUrl: () => "",
  activeCraftOnly: source === "telemachus",
});

// As JRTI and Telemachus name them in the game.
const ALL = [
  cam("jrti", "Acapello kerbalism.NavCam"),
  cam("jrti", "Acapello kerbalism.LaunchCam"),
  cam("jrti", "Butterfly Rover 2.NavCam Color"),
  cam("jrti", "Butterfly Rover 2.NavCam Low-Light"),
  cam("telemachus", "TelemachusFlightCamera"),
  cam("telemachus", "RPMCamera-ExtCam1"),
];
const names = (cs: FeedCamera[]) => cs.map((c) => c.name);

describe("cameras on the craft", () => {
  it("lists the active craft's JRTI cameras and Telemachus's cameras", () => {
    expect(names(camerasOnCraft(ALL, { name: "Acapello kerbalism", followsActive: true }))).toEqual([
      "Acapello kerbalism.NavCam",
      "Acapello kerbalism.LaunchCam",
      "TelemachusFlightCamera",
      "RPMCamera-ExtCam1",
    ]);
  });

  it("leaves out Telemachus's cameras when following a craft that isn't the active one", () => {
    expect(names(camerasOnCraft(ALL, { name: "Butterfly Rover 2", followsActive: false }))).toEqual([
      "Butterfly Rover 2.NavCam Color",
      "Butterfly Rover 2.NavCam Low-Light",
    ]);
  });

  it("matches the whole craft name, not a craft whose name starts the same way", () => {
    const list = [cam("jrti", "Rover.NavCam"), cam("jrti", "Rover 2.NavCam")];
    expect(names(camerasOnCraft(list, { name: "Rover", followsActive: false }))).toEqual(["Rover.NavCam"]);
  });

  it("keeps every camera while the craft's name isn't known", () => {
    expect(camerasOnCraft(ALL, { name: undefined, followsActive: true })).toBe(ALL);
  });
});
