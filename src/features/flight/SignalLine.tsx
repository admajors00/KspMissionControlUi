import { useSignal } from "../../app/hooks";
import { SIGNAL_TEXT } from "../../core/api/protocol";

/** The craft's signal in words, amber when it isn't nominal. */
export function SignalLine() {
  const { code, linkOk } = useSignal();
  return (
    <div className="dim signal-line">
      SIG: <span className={code === 0 ? "" : "warn"}>{linkOk ? (SIGNAL_TEXT[code] ?? code) : "NO CARRIER"}</span>
    </div>
  );
}
