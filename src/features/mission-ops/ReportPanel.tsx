import { useState } from "react";
import { useMyRole, useServices } from "../../app/hooks";

const QUICK = ["CHARGE FALLING FASTER THAN EXPECTED", "PROPELLANT DROPPING WITH ENGINES OFF", "ATTITUDE NOT HOLDING", "SIGNAL WEAK / LOST", "CO₂ RISING"];

export function ReportPanel() {
  const role = useMyRole();
  const [text, setText] = useState("");
  const { ops, session } = useServices();
  const report = (text: string) => ops.send({ t: "report", text, craft: session.craftName() });
  return (
    <>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          report(text.trim());
          setText("");
        }}
      >
        <label className="field" style={{ flex: 1 }}>
          {role ?? "STATION"} REPORTS
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="WHAT DO YOU SEE? e.g. EC DOWN 2 PERCENT A MINUTE IN SUNLIGHT" />
        </label>
        <button className="pb red-face" type="submit" disabled={!role}>REPORT</button>
      </form>
      <div className="row" style={{ flexWrap: "wrap", marginTop: 6 }}>
        {QUICK.map((q) => (
          <button key={q} className="role-chip none" disabled={!role} onClick={() => report(q)}>
            {q}
          </button>
        ))}
      </div>
      <p className="dim" style={{ fontSize: 11, margin: "6px 0 0" }}>REPORTS GO TO THE MISSION LOG FOR FLIGHT, AND THEIR TIMING INTO THE DEBRIEF.</p>
    </>
  );
}
