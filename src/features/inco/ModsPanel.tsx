import { useNamedTelemetry, useTelemetryState } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { Lamp } from "../../ui/components";

export function ModsPanel() {
  const unknown = useTelemetryState((s) => s.unknown);
  const errors = useTelemetryState((s) => s.errors);
  const { mods } = useNamedTelemetry({ mods: K.mods });
  const modList = mods && typeof mods === "object" && !Array.isArray(mods) ? Object.entries(mods) : [];
  return (
    <>
      <div className="annunciators">
        {modList.length === 0 && <div className="dim">NO DATA</div>}
        {modList.map(([m, on]) => (
          <Lamp key={m} label={m.toUpperCase()} on={on === true} color="green" />
        ))}
      </div>
      {(unknown.length > 0 || Object.keys(errors).length > 0) && (
        <div className="screen amber" style={{ fontSize: 15, maxHeight: 120, overflow: "auto" }}>
          {unknown.map((u) => (
            <div key={u}>UNKNOWN KEY: {u}</div>
          ))}
          {Object.entries(errors).map(([k, e]) => (
            <div key={k}>
              ERR {k}: {e.split("\n")[0].slice(0, 120)}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
