import { useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { useSend, useServices, useSignal } from "../../app/hooks";
import { DANGEROUS } from "../../core/api/keys";
import { fmtMET } from "../../ui/format";

export function CommandLogPanel() {
  const { canCommand } = useSignal();
  return (
    <>
      <CommandLog />
      <CommandLine enabled={canCommand} />
    </>
  );
}

function CommandLog() {
  const log = useStore(useServices().log.store, (s) => s.entries);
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
  const send = useSend();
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
