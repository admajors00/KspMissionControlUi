import { useEffect, useRef, useState } from "react";
import { CMD, DANGEROUS, K } from "../api/keys";
import { send, useMC, useSignal } from "../state/store";
import { GuardedSwitch, Panel } from "../ui/components";
import { fmtMET } from "../ui/format";
import { ActionGroups, CautionWarning, SystemToggle } from "./common";
import { StationGrid } from "../ui/layout";

export function CapcomConsole() {
  const { canCommand } = useSignal();
  return (
    <StationGrid station="capcom">
      <Panel title="VEHICLE SYSTEMS" className="span-5">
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
      </Panel>

      <Panel title="CAPCOM — UPLINK / DOWNLINK LOG" className="span-7">
        <CommandLog />
        <CommandLine enabled={canCommand} />
      </Panel>

      <Panel title="CRITICAL COMMANDS" className="span-8" hazard>
        <div className="row" style={{ justifyContent: "space-around" }}>
          <GuardedSwitch label="STAGE" onFire={() => send(CMD.stage)} disabled={!canCommand} />
          <GuardedSwitch label="ABORT" onFire={() => send(CMD.abort)} disabled={!canCommand} armMs={2000} />
          <GuardedSwitch label="QUICKSAVE" onFire={() => send(CMD.quickSave)} disabled={!canCommand} />
          <GuardedSwitch label="QUICKLOAD" onFire={() => send(CMD.quickLoad)} disabled={!canCommand} armMs={2000} />
          <GuardedSwitch label="REVERT LAUNCH" onFire={() => send(CMD.revertToLaunch)} disabled={!canCommand} armMs={2000} />
          <GuardedSwitch label="REVERT VAB" onFire={() => send(CMD.revertToEditor)} disabled={!canCommand} armMs={2000} />
        </div>
      </Panel>

      <Panel title="CAUTION & WARNING" className="span-4" hazard>
        <CautionWarning />
      </Panel>
    </StationGrid>
  );
}

function CommandLog() {
  const log = useMC((s) => s.log);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight });
  }, [log.length]);
  return (
    <div className="screen log" ref={ref} role="log" aria-live="polite" aria-label="Command log">
      {log.length === 0 && <div className="dim">AWAITING TRAFFIC…</div>}
      {log.map((e) => (
        <div className="entry" key={e.id}>
          <span className="t">{e.met !== undefined ? fmtMET(e.met).slice(4) : new Date(e.at).toLocaleTimeString([], { hour12: false })}</span>
          <span className={e.dir === "sys" ? "sys" : "dim"}>{e.dir === "up" ? "▲" : e.dir === "down" ? "▼" : "◆"}</span>
          <span className={e.dir === "sys" ? "sys" : ""}>{e.text}</span>
          <span className={e.status ?? ""}>
            {e.status === "pending" ? "…" : e.status === "ack" ? `ACK ${e.detail ?? ""}` : e.status === "nak" ? `NAK ${e.detail ?? ""}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Raw command line: type any Telemachus action, e.g. f.setSASMode[Prograde]. */
function CommandLine(props: { enabled: boolean }) {
  const [text, setText] = useState("");
  const [hist, setHist] = useState<string[]>([]);
  const [hi, setHi] = useState(-1);
  const [confirm, setConfirm] = useState<string | null>(null);
  const submit = (cmd: string) => {
    const key = cmd.split("[")[0];
    if (DANGEROUS.has(key) && confirm !== cmd) {
      setConfirm(cmd);
      return;
    }
    setConfirm(null);
    setHist((h) => [...h.filter((x) => x !== cmd), cmd].slice(-50));
    setHi(-1);
    setText("");
    void send(cmd);
  };
  return (
    <form
      className="cmdline"
      onSubmit={(e) => {
        e.preventDefault();
        const c = text.trim();
        if (c) submit(c);
      }}
    >
      <label className="sr-only" htmlFor="cmd">
        Command
      </label>
      <input
        id="cmd"
        value={text}
        disabled={!props.enabled}
        placeholder={props.enabled ? "ENTER CMD  e.g. f.setSASMode[Prograde]" : "UPLINK INHIBITED"}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value);
          setConfirm(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp" && hist.length) {
            e.preventDefault();
            const i = hi < 0 ? hist.length - 1 : Math.max(0, hi - 1);
            setHi(i);
            setText(hist[i]);
          } else if (e.key === "ArrowDown" && hi >= 0) {
            e.preventDefault();
            const i = hi + 1;
            if (i >= hist.length) {
              setHi(-1);
              setText("");
            } else {
              setHi(i);
              setText(hist[i]);
            }
          }
        }}
      />
      <button className={`pb ${confirm ? "red-face" : "amber-face"}`} disabled={!props.enabled} style={{ minWidth: 110 }}>
        {confirm ? "CONFIRM" : "EXECUTE"}
      </button>
    </form>
  );
}
