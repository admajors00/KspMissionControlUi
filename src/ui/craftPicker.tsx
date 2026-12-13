import { useEffect, useState } from "react";
import type { CraftInfo } from "../links/types";
import { addLog, getCraftDirectory, useMC } from "../state/store";
import { Panel, PushButton } from "./components";

const RANGES: [number, string][] = [
  [0, "DEFAULT"],
  [10000, "10 KM"],
  [25000, "25 KM"],
  [100000, "100 KM"],
];

const SITUATION: Record<string, string> = {
  preLaunch: "PRE-LAUNCH",
  orbiting: "ORBITING",
  subOrbital: "SUB-ORBITAL",
  escaping: "ESCAPING",
  flying: "FLYING",
  landed: "LANDED",
  splashed: "SPLASHED",
  docked: "DOCKED",
};

function fmtRange(m: number): string {
  if (m >= 1000) return `${(m / 1000).toFixed(m >= 10000 ? 0 : 1)} KM`;
  return `${Math.round(m)} M`;
}

/**
 * Pick which craft this browser follows (telemetry, commands and keyboard control go to it), make a craft
 * KSP's active one, and keep a craft simulated further from the active craft.
 */
export function CraftPicker({ onClose }: { onClose: () => void }) {
  const dir = getCraftDirectory();
  const craft = useMC((s) => s.craft);
  const krpcLink = useMC((s) => s.krpcLink);
  const [list, setList] = useState<CraftInfo[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!dir || krpcLink !== "open") return;
    let alive = true;
    const load = () =>
      dir
        .listCraft()
        .then((l) => alive && setList(l))
        .catch((e) => alive && setErr(String(e.message ?? e).toUpperCase()));
    void load();
    const t = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [dir, krpcLink]);

  const act = async (label: string, fn: () => Promise<void>) => {
    setBusy(label);
    setErr("");
    try {
      await fn();
      setList(await dir!.listCraft());
    } catch (e) {
      setErr(String((e as Error).message ?? e).toUpperCase());
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="modal-scrim" role="dialog" aria-modal="true" aria-label="Choose craft" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="modal wide">
        <Panel title="CRAFT SELECTION — KRPC" hazard>
          {!dir ? (
            <p className="dim">KRPC IS OFF. TURN IT ON IN THE LINK DIALOG TO SEE AND FLY OTHER CRAFT.</p>
          ) : krpcLink !== "open" ? (
            <p className="dim">KRPC LINK {krpcLink.toUpperCase()} — WAITING FOR THE KRPC SERVER…</p>
          ) : (
            <>
              <p className="dim" style={{ margin: 0, fontSize: 12, lineHeight: 1.4 }}>
                THIS BROWSER'S TELEMETRY, COMMANDS AND KEYBOARD CONTROL GO TO THE CRAFT YOU FOLLOW. OTHER BROWSERS CAN FOLLOW OTHER CRAFT.
                A CRAFT ONLY RESPONDS WHILE IT IS IN PHYSICS RANGE OF KSP'S ACTIVE CRAFT (IN ORBIT ONLY ~350 M BY DEFAULT) — RAISE ITS RANGE TO KEEP IT
                FLYING. STAGING AND MANEUVER NODES ONLY WORK ON THE ACTIVE CRAFT.
              </p>
              <div className="craft-list" role="list">
                <div className={`craft-row ${craft.selection === null ? "sel" : ""}`} role="listitem">
                  <div className="craft-main">
                    <b>FOLLOW KSP'S ACTIVE CRAFT</b>
                    <span className="dim">WHATEVER CRAFT THE GAME HAS IN FOCUS</span>
                  </div>
                  <div className="craft-actions">
                    <PushButton label={craft.selection === null ? "FOLLOWING" : "FOLLOW"} lit={craft.selection === null} tone="green" onPress={() => dir.select(null)} />
                  </div>
                </div>
                {(list ?? []).map((c) => {
                  const followed = craft.selection === c.id;
                  return (
                    <div className={`craft-row ${followed ? "sel" : ""}`} role="listitem" key={c.id}>
                      <div className="craft-main">
                        <b>{c.name.toUpperCase()}</b>
                        <span className="dim">
                          {c.type.toUpperCase()} · {c.body.toUpperCase()} · {SITUATION[c.situation] ?? c.situation.toUpperCase()}
                        </span>
                        <span className="craft-badges">
                          {c.isActive && <span className="badge green">ACTIVE</span>}
                          {c.loaded ? (c.packed ? <span className="badge amber">ON RAILS</span> : <span className="badge green">SIMULATED</span>) : <span className="badge">UNLOADED</span>}
                          {c.physicsRange > 0 && !c.isActive && <span className="badge">RANGE {fmtRange(c.physicsRange)}</span>}
                        </span>
                      </div>
                      <div className="craft-actions">
                        <PushButton label={followed ? "FOLLOWING" : "FOLLOW"} lit={followed} tone="green" onPress={() => dir.select(c.id)} />
                        <PushButton
                          label="MAKE ACTIVE"
                          disabled={c.isActive || busy !== null}
                          onPress={() =>
                            act(`active-${c.id}`, async () => {
                              await dir.makeActive(c.id);
                              addLog("up", `KRPC SET ACTIVE CRAFT — ${c.name.toUpperCase()}`);
                            })
                          }
                          title="Switch KSP's active craft (camera and in-game keyboard follow it). Far-away craft make KSP reload the scene."
                        />
                        <label className="craft-range" title="Keep this craft fully simulated out to this distance from the active craft">
                          PHYSICS
                          <select
                            value={RANGES.some(([m]) => m === Math.round(c.physicsRange)) ? Math.round(c.physicsRange) : 0}
                            disabled={c.isActive || busy !== null}
                            onChange={(e) =>
                              act(`range-${c.id}`, async () => {
                                const m = Number(e.target.value);
                                await dir.setPhysicsRange(c.id, m);
                                addLog("up", `KRPC PHYSICS RANGE ${m ? fmtRange(m) : "DEFAULT"} — ${c.name.toUpperCase()}`);
                              })
                            }
                          >
                            {RANGES.map(([m, l]) => (
                              <option key={m} value={m}>
                                {l}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    </div>
                  );
                })}
                {list === null && <div className="dim">LISTING CRAFT…</div>}
              </div>
            </>
          )}
          {err && <div className="screen amber">{err}</div>}
          <div className="row">
            <PushButton label="CLOSE" face="amber" onPress={onClose} />
          </div>
        </Panel>
      </div>
    </div>
  );
}
