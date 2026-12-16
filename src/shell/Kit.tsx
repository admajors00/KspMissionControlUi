import { useState } from "react";
import { Gauge, GuardedSwitch, KV, Lamp, Panel, PushButton, Rotary, SevenSeg, ThrottleLever } from "../ui/components";
import { OrbitPlot } from "../ui/instruments";
import { Navball } from "../ui/navball";

/** Living style sheet of the console parts (open #/kit). */
export function Kit() {
  const [thr, setThr] = useState(0.4);
  const [sel, setSel] = useState("b");
  const [lit, setLit] = useState(true);
  return (
    <div className="grid">
      <Panel title="SEVEN-SEGMENT READOUTS" className="span-6">
        <div className="row">
          <SevenSeg label="AMBER BIG" value="12345.6" unit="m" size="big" />
          <SevenSeg label="GREEN" value="-42.0" unit="m/s" tone="green" />
          <SevenSeg label="RED" value="99" unit="K" tone="red" />
        </div>
      </Panel>
      <Panel title="ANNUNCIATORS" className="span-6" hazard>
        <div className="annunciators">
          <Lamp label="GREEN" on color="green" />
          <Lamp label="AMBER" on color="amber" />
          <Lamp label="RED BLINK" on color="red" blink />
          <Lamp label="WHITE" on color="white" />
          <Lamp label="OFF" on={false} />
        </div>
      </Panel>
      <Panel title="CONTROLS" className="span-8">
        <div className="row" style={{ alignItems: "center" }}>
          <GuardedSwitch label="GUARDED" onFire={() => undefined} />
          <GuardedSwitch label="ARM+FIRE" onFire={() => undefined} armMs={2000} />
          <Rotary label="ROTARY" value={sel} onSelect={setSel} options={["a", "b", "c", "d", "e"].map((x) => ({ value: x, label: x.toUpperCase() }))} />
          <div style={{ maxWidth: 70 }}>
            <ThrottleLever value={thr} onChange={setThr} />
          </div>
        </div>
        <div className="btn-grid">
          <PushButton label="LIT" lit={lit} onPress={() => setLit(!lit)} />
          <PushButton label="AMBER" face="amber" onPress={() => undefined} />
          <PushButton label="RED" face="red" onPress={() => undefined} />
          <PushButton label="DISABLED" disabled onPress={() => undefined} />
        </div>
      </Panel>
      <Panel title="CRT" className="span-4">
        <div className="screen">
          <KV rows={[["KEY", "VALUE", "u"], ["ALTITUDE", "71.2", "km"]]} />
        </div>
        <div className="screen amber">AMBER SCREEN</div>
        <Gauge label="FUEL" value={30} max={100} />
        <Gauge label="LOW" value={8} max={100} />
      </Panel>
      <Panel title="INSTRUMENTS" className="span-12">
        <div className="row">
          <Navball heading={45} pitch={20} roll={-15} />
          <div className="screen">
            <OrbitPlot sma={800000} ecc={0.15} argPe={30} trueAnomaly={120} bodyRadius={600000} atmosphere={70000} bodyName="Kerbin" />
          </div>
        </div>
      </Panel>
    </div>
  );
}
