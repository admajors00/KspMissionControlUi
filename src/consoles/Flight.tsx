import { CMD, K } from "../api/keys";
import { send, useSignal } from "../state/store";
import { GuardedSwitch, Panel } from "../ui/components";
import { CameraFeed } from "../ui/camera";
import { DataPanel } from "../ui/datapanel";
import { StationGrid } from "../ui/layout";
import { CautionWarning } from "./common";

export function FlightConsole() {
  const { canCommand } = useSignal();
  return (
    <StationGrid station="flight">
      <DataPanel
        id="FLIGHT DYNAMICS SUMMARY"
        title="FLIGHT DYNAMICS SUMMARY"
        span={8}
        fields={[
          { key: K.altitude, label: "ALTITUDE ASL", view: "big", format: "dist" },
          { key: K.surfaceSpeed, label: "SURFACE VEL", view: "big", format: "num1", unit: "m/s" },
          { key: K.orbitalVelocity, label: "ORBITAL VEL", view: "big", format: "num1", unit: "m/s", tone: "green" },
          { key: K.ApA, label: "APOAPSIS", view: "seg", format: "dist" },
          { key: K.PeA, label: "PERIAPSIS", view: "seg", format: "dist", redBelow: 0 },
          { key: K.timeToAp, label: "T-APOAPSIS", view: "seg", format: "num0", unit: "s" },
          { key: K.verticalSpeed, label: "VERT SPEED", view: "seg", format: "num1", unit: "m/s", tone: "green", redBelow: -50 },
          { key: K.altitude, label: "ALT", view: "chart", format: "kilo" },
          { key: K.surfaceSpeed, label: "VEL SRF", view: "chart", format: "num0", color: "#ffb000" },
        ]}
      />

      <Panel title="CAUTION & WARNING" className="span-4" hazard>
        <CautionWarning />
      </Panel>

      <DataPanel
        id="TRAJECTORY"
        title="TRAJECTORY"
        span={4}
        fields={[
          { key: K.geeForce, label: "G LOAD", view: "row", format: "num2", unit: "g" },
          { key: K.mach, label: "MACH", view: "row", format: "num2", unit: "" },
          { key: K.dynPressure, label: "DYN Q", view: "row", format: "num2", unit: "kPa" },
          { key: K.radarAlt, label: "RADAR ALT", view: "row", format: "dist" },
          { key: K.timeToAp, label: "T-AP", view: "row", format: "duration" },
          { key: K.lat, key2: K.lon, label: "POSITION", view: "row", format: "latlon" },
          { key: K.currentStage, label: "STAGE", view: "row", format: "num0" },
          { key: K.geeForce, label: "G", view: "chart", format: "num1", color: "#ff6b60", height: 90 },
        ]}
      />

      <Panel title="FIDO TV — CAMERA 1" className="span-4">
        <CameraFeed id="flight" />
      </Panel>

      <Panel title="BOOSTER — STAGING" className="span-4" hazard>
        <div className="row" style={{ justifyContent: "space-around" }}>
          <GuardedSwitch label="STAGE" onFire={() => send(CMD.stage)} disabled={!canCommand} />
          <GuardedSwitch label="ABORT" onFire={() => send(CMD.abort)} disabled={!canCommand} armMs={2000} />
        </div>
        <p className="dim" style={{ margin: 0, fontSize: 12 }}>
          LIFT GUARD, THEN FLIP. ABORT REQUIRES A SECOND FLIP WITHIN 2 S.
        </p>
      </Panel>
    </StationGrid>
  );
}
