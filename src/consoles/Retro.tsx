import { CMD, K, WARP_RATES } from "../api/keys";
import { action, asBool, asNumber } from "../api/protocol";
import { send, useMC, useTelemetry } from "../state/store";
import { Panel, PushButton, Rotary, SevenSeg } from "../ui/components";
import { fmtMET, fmtNum, fmtUT } from "../ui/format";
import { StationGrid } from "../ui/layout";
import { DataPanel } from "../ui/datapanel";

export function RetroConsole() {
  const link = useMC((s) => s.link);
  const v = useTelemetry([K.ut, K.missionTime, K.warpRate, K.warpIndex, K.isPaused]);
  const n = v.map((x) => asNumber(x));
  const paused = asBool(v[4]) === true;
  // Time warp and pause work regardless of the antenna state (t.* handlers aren't gated by p.paused).
  const can = link === "open";
  return (
    <StationGrid station="retro">
      <Panel title="MISSION CLOCKS" className="span-4">
        <SevenSeg label="MISSION ELAPSED TIME  DDD:HH:MM:SS" value={fmtMET(n[1])} />
        <SevenSeg label="UNIVERSAL TIME" value={fmtUT(n[0]).replace(/[YD]/g, "")} tone="green" />
        <div className="row">
          <SevenSeg label="WARP RATE" value={fmtNum(n[2], 0)} unit="×" />
        </div>
      </Panel>

      <Panel title="TIME WARP CONTROL" className="span-4" hazard>
        <Rotary
          label="WARP SELECT"
          options={WARP_RATES.map((r, i) => ({ value: String(i), label: `${r >= 1000 ? r / 1000 + "K" : r}×` }))}
          value={n[3] !== undefined ? String(n[3]) : undefined}
          onSelect={(i) => send(action(CMD.timeWarp, i))}
          disabled={!can}
        />
        <div className="row">
          <PushButton label="WARP STOP" face="red" onPress={() => send(action(CMD.timeWarp, 0))} disabled={!can} />
          <PushButton label={paused ? "RESUME" : "PAUSE"} lit={paused} tone="amber" onPress={() => send(paused ? CMD.unpause : CMD.pause)} disabled={!can} />
          <PushButton label="MAP VIEW" onPress={() => send(CMD.mapToggle)} disabled={!can} />
        </div>
      </Panel>

      <DataPanel
        id="RETRO — LANDING PREDICTION"
        title="RETRO — LANDING PREDICTION"
        span={4}
        fields={[
          { key: K.timeToImpact, label: "TIME TO IMPACT", view: "seg", format: "num1", unit: "s", redBelow: 15 },
          { key: K.speedAtImpact, label: "IMPACT SPEED", view: "seg", format: "num1", unit: "m/s" },
          { key: K.suicideBurn, label: "SUICIDE BURN IN", view: "seg", format: "num1", unit: "s", tone: "green", redBelow: 5, newRow: true },
          { key: K.situation, label: "SITUATION", view: "row", format: "text" },
          { key: K.radarAlt, label: "RADAR ALT", view: "row", format: "num0", unit: "m" },
          { key: K.verticalSpeed, label: "VERT SPD", view: "row", format: "num1", unit: "m/s" },
          { key: K.predictedLat, key2: K.predictedLon, label: "IMPACT AT", view: "row", format: "latlon" },
          { key: K.timeToImpact, label: "T-IMPACT", view: "row", format: "duration" },
        ]}
      />
    </StationGrid>
  );
}
