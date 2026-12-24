import { useState } from "react";
import { shortResource } from "../../../shared/domain/resources";
import { type PartInfo, partLabel } from "../../../shared/parts/types";
import type { RunPartCommand } from "./BoardContext";

/** Pump a resource from one part to another. */
export function TransferForm(props: { parts: PartInfo[]; resources: string[]; disabled: boolean; run: RunPartCommand }) {
  const [res, setRes] = useState(props.resources[0]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("50");
  const holders = props.parts.filter((p) => p.resources.some((r) => r.name === res && r.max > 0));
  const ok = from && to && from !== to && Number(amount) > 0 && !props.disabled;
  return (
    <form
      className="sb-transfer"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) void props.run("transfer", { op: "transfer", from, to, resource: res, amount: Number(amount) });
      }}
    >
      <span className="sb-res-name">TRANSFER</span>
      <select value={res} onChange={(e) => setRes(e.target.value)} aria-label="Resource">
        {props.resources.map((r) => (
          <option key={r} value={r}>
            {shortResource(r)}
          </option>
        ))}
      </select>
      <select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From part">
        <option value="">FROM…</option>
        {holders.map((p) => (
          <option key={p.id} value={p.id}>
            {partLabel(p)}
          </option>
        ))}
      </select>
      <span>→</span>
      <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="To part">
        <option value="">TO…</option>
        {holders.map((p) => (
          <option key={p.id} value={p.id}>
            {partLabel(p)}
          </option>
        ))}
      </select>
      <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" aria-label="Amount" className="u-width-64px" />
      <button className="sb-sw on green" type="submit" disabled={!ok}>
        MOVE
      </button>
    </form>
  );
}
