import { useState } from "react";
import { useMission, useOps, useServices } from "../../app/hooks";
import { DEFAULT_KRPC } from "../../core/links/krpc/settings";
import { PushButton } from "../../ui/components";

export function EnginePanel() {
  const pub = useMission();
  const sim = useOps((s) => s.sim);
  const { ops, krpcSettings } = useServices();
  const [addr, setAddr] = useState("localhost");
  const [port, setPort] = useState(() => String(krpcSettings.get().port));
  const eng = pub.engine;
  return (
    <>
      <div className={`screen ${eng.state === "ready" ? "" : "amber"}`}>
        {eng.state === "ready" ? `CONNECTED TO KRPC AT ${eng.address}` : eng.state === "connecting" ? `CONNECTING TO ${eng.address}…` : eng.state === "error" ? `ERROR: ${eng.message?.toUpperCase()}` : "NOT CONNECTED"}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          ops.send({ t: "sim.connect", address: addr.trim() || "localhost", port: Number(port) || DEFAULT_KRPC.port });
        }}
      >
        <label className="field" style={{ flex: 3 }}>
          KRPC HOST (FROM THE DEV SERVER)
          <input value={addr} onChange={(e) => setAddr(e.target.value)} />
        </label>
        <label className="field" style={{ flex: 1 }}>
          PORT
          <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} />
        </label>
        <button className="pb amber-face" type="submit">CONNECT</button>
      </form>
      <p className="dim" style={{ fontSize: 11, margin: 0 }}>
        THE ENGINE RUNS IN THE DEV SERVER WITH ITS OWN KRPC CONNECTION ("MISSION CONTROL FAULT ENGINE"). "LOCALHOST" WHEN KSP RUNS ON THE SAME PC.
      </p>
      <div className="row" style={{ marginTop: 8, flexWrap: "wrap" }}>
        <PushButton label="EASY" lit={pub.difficulty === "easy"} onPress={() => ops.send({ t: "difficulty", value: "easy" })} title="Switchboards show each bank's and tank's level" />
        <PushButton label="HARD" lit={pub.difficulty === "hard"} tone="amber" onPress={() => ops.send({ t: "difficulty", value: "hard" })} title="Switchboards show only craft totals: faults found by isolation tests" />
        <PushButton label="BROWNOUT CASCADE" lit={!!sim?.cascade} tone="amber" onPress={() => ops.send({ t: "sim.cascade", on: !sim?.cascade })} title="On a craft with an active fault, charge under 10% shuts down its reaction wheels until it's back over 25%" />
        <PushButton label={pub.debriefPublished ? "HIDE DEBRIEF" : "PUBLISH DEBRIEF"} lit={pub.debriefPublished} tone="red" onPress={() => ops.send({ t: "sim.publish", on: !pub.debriefPublished })} title="Show the fault timeline to everyone" />
      </div>
    </>
  );
}
