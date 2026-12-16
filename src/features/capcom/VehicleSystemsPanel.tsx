import { CMD, K } from "../../core/api/keys";
import { SystemToggle } from "../../widgets/SystemToggle";

export function VehicleSystemsPanel() {
  return (
    <>
      <div className="btn-grid" style={{ gridTemplateColumns: "repeat(4, 1fr)" }}>
        <SystemToggle label="SAS" cmd={CMD.sas} stateKey={K.sasValue} />
        <SystemToggle label="RCS" cmd={CMD.rcs} stateKey={K.rcsValue} />
        <SystemToggle label="GEAR" cmd={CMD.gear} stateKey={K.gearValue} />
        <SystemToggle label="BRAKES" cmd={CMD.brake} stateKey={K.brakeValue} tone="amber" />
        <SystemToggle label="LIGHTS" cmd={CMD.light} stateKey={K.lightValue} tone="amber" />
        <SystemToggle label="PRECISION" cmd={CMD.precision} stateKey={K.precisionValue} tone="amber" />
      </div>
      <h3 className="dim" style={{ margin: "6px 0 0", fontFamily: "var(--stencil)", letterSpacing: 2, color: "var(--plate)" }}>
        ACTION GROUPS
      </h3>
      <ActionGroups />
    </>
  );
}

function ActionGroups() {
  return (
    <div className="btn-grid" style={{ gridTemplateColumns: "repeat(5, 1fr)" }}>
      {Array.from({ length: 10 }, (_, i) => (
        <SystemToggle key={i} label={`AG ${i + 1}`} cmd={CMD.ag(i + 1)} stateKey={CMD.agValue(i + 1)} tone="amber" />
      ))}
    </div>
  );
}
