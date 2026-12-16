import { type ReactNode, useState } from "react";
import { shortResource } from "../../../shared/domain/resources";
import { type PartCommand, type PartInfo, partLabel } from "../../../shared/parts/types";
import type { BoardContext } from "./BoardContext";
import { BOARD, fmtAmount, isPowerProcess } from "./boards";
import type { Folder } from "./folders";

/** One line item, always four fixed columns: label · gauge · value · switch, so every row lines up. */
function LineItem(props: { label: string; gauge?: ReactNode; value?: ReactNode; control?: ReactNode; locked?: boolean }) {
  return (
    <div className={`sb-item ${props.locked ? "locked" : ""}`}>
      <span className="sb-item-label" title={props.label}>
        {props.label}
      </span>
      <span className="sb-item-gauge">{props.gauge}</span>
      <span className="sb-item-value">{props.value}</span>
      <span className="sb-item-ctl">{props.control}</span>
    </div>
  );
}

/** One part and its switches for this board. */
export function PartCard(props: { p: PartInfo; ctx: BoardContext; folders: Folder[]; folderId: string; onMove: (folderId: string) => void }) {
  const { p, ctx } = props;
  const { kind, hard, allowed, busy, run } = ctx;
  const board = BOARD[kind];
  const label = partLabel(p);
  const sw = (key: string, on: boolean, text: string, cmd: PartCommand, tone: "green" | "amber" | "red" = "green") => (
    <button
      className={`sb-sw ${on ? `on ${tone}` : ""}`}
      disabled={!allowed || busy === key}
      aria-pressed={on}
      aria-label={`${label}: ${text}`}
      onClick={() => void run(key, cmd)}
      title={allowed ? undefined : `Only ${ctx.owners} can work this switchboard`}
    >
      {text}
    </button>
  );
  const items: ReactNode[] = [];
  for (const r of p.resources.filter((x) => board.resources.includes(x.name) && x.max > 0)) {
    const pct = Math.max(0, Math.min(100, (r.amount / r.max) * 100));
    items.push(
      <LineItem
        key={`r:${r.name}`}
        label={shortResource(r.name)}
        locked={!r.enabled}
        gauge={hard ? <span className="dim">——</span> : <span className={`sb-bar ${pct < 15 ? "low" : ""}`}><span style={{ width: `${pct}%` }} /></span>}
        value={hard ? "" : fmtAmount(r.amount)}
        control={sw(`${p.id}:${r.name}`, r.enabled, r.enabled ? "FLOW" : "LOCKED", { op: "flow", part: p.id, resource: r.name, enabled: !r.enabled }, r.enabled ? "green" : "red")}
      />,
    );
  }
  if (kind === "power") {
    if (p.solar)
      items.push(
        <LineItem
          key="solar"
          label="SOLAR"
          value={hard ? "" : `${p.solar.energyFlow.toFixed(2)}/s`}
          control={p.solar.deployable ? sw(`${p.id}:solar`, p.solar.deployed, p.solar.deployed ? "EXTENDED" : "RETRACTED", { op: "solar", part: p.id, deployed: !p.solar.deployed }) : <span className="dim">FIXED</span>}
        />,
      );
    p.converters?.forEach((c, i) =>
      items.push(<LineItem key={`c${i}`} label={c.name.toUpperCase()} control={sw(`${p.id}:conv${i}`, c.active, c.active ? "RUNNING" : "STOPPED", { op: "converter", part: p.id, index: i, active: !c.active })} />),
    );
    if (p.wheel) items.push(<LineItem key="wheel" label="REACTION WHEEL" control={sw(`${p.id}:wheel`, p.wheel.active, p.wheel.active ? "ON" : "OFF", { op: "wheel", part: p.id, active: !p.wheel.active })} />);
    if (p.light) items.push(<LineItem key="light" label="LIGHT" control={sw(`${p.id}:light`, p.light.active, p.light.active ? "ON" : "OFF", { op: "light", part: p.id, active: !p.light.active }, "amber")} />);
    if (p.radiator?.deployable)
      items.push(<LineItem key="rad" label="RADIATOR" control={sw(`${p.id}:rad`, p.radiator.deployed, p.radiator.deployed ? "EXTENDED" : "RETRACTED", { op: "radiator", part: p.id, deployed: !p.radiator.deployed })} />);
  }
  if (kind === "life" || (kind === "power" && isPowerProcess(p)))
    p.processes?.forEach((pr) =>
      items.push(
        <LineItem key={`pr:${pr.name}`} label={pr.name.toUpperCase()} control={sw(`${p.id}:proc:${pr.name}`, pr.running, pr.running ? "RUNNING" : "STOPPED", { op: "process", part: p.id, name: pr.name, running: !pr.running })} />,
      ),
    );
  if (kind === "propellant" && p.engine) {
    const eng = p.engine;
    items.push(<LineItem key="eng" label="ENGINE" control={sw(`${p.id}:eng`, eng.active, eng.active ? "ACTIVE" : "SHUTDOWN", { op: "engine", part: p.id, active: !eng.active })} />);
    if (eng.gimballed)
      items.push(
        <LineItem key="gim" label="GIMBAL" control={sw(`${p.id}:gim`, !eng.gimbalLocked, eng.gimbalLocked ? "LOCKED" : "FREE", { op: "gimbalLock", part: p.id, locked: !eng.gimbalLocked }, eng.gimbalLocked ? "red" : "green")} />,
      );
    items.push(<ThrustLimit key="lim" p={p} ctx={ctx} />);
  }
  if (kind === "propellant" && p.crossfeed)
    items.push(<LineItem key="cf" label="CROSSFEED" control={sw(`${p.id}:cf`, p.crossfeed.enabled, p.crossfeed.enabled ? "ON" : "OFF", { op: "crossfeed", part: p.id, enabled: !p.crossfeed.enabled })} />);
  if (kind === "comms" && p.antenna)
    items.push(
      <LineItem
        key="ant"
        label="ANTENNA"
        control={p.antenna.deployable ? sw(`${p.id}:ant`, p.antenna.deployed, p.antenna.deployed ? "EXTENDED" : "RETRACTED", { op: "antenna", part: p.id, deployed: !p.antenna.deployed }) : <span className="dim">FIXED</span>}
      />,
    );

  const sub = p.tag.trim() ? p.title : null;
  const current = props.folders.find((f) => f.id === props.folderId);
  const inAuto = current?.auto ?? true;
  return (
    <div className="sb-part">
      <div
        className="sb-part-head"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData("application/x-mc-part", label);
          e.dataTransfer.effectAllowed = "move";
        }}
        title="Drag onto a folder to move this part"
      >
        <span className="sb-grip" aria-hidden>
          ⋮⋮
        </span>
        <span className="sb-part-name">
          <b>{label}</b>
          {sub && <span className="dim">{sub}</span>}
        </span>
        <select className="sb-move" value={props.folderId} onChange={(e) => props.onMove(e.target.value)} aria-label={`Folder for ${label}`}>
          {/* Back to the automatic group by type, or into one of the user's folders (moving between auto groups makes no sense). */}
          {inAuto ? <option value={props.folderId}>{`AUTO: ${current?.name ?? ""}`}</option> : <option value="auto:">AUTO (BY TYPE)</option>}
          {props.folders
            .filter((f) => !f.auto)
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
        </select>
      </div>
      <div className="sb-items">{items}</div>
    </div>
  );
}

function ThrustLimit(props: { p: PartInfo; ctx: BoardContext }) {
  const { p, ctx } = props;
  const [v, setV] = useState(p.engine!.thrustLimit);
  const apply = () => void ctx.run(`${p.id}:lim`, { op: "thrustLimit", part: p.id, value: v });
  return (
    <LineItem
      label="THRUST LIMIT"
      gauge={
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          disabled={!ctx.allowed}
          value={v}
          onChange={(e) => setV(Number(e.target.value))}
          onPointerUp={apply}
          onKeyUp={apply}
          aria-label={`Thrust limit ${partLabel(p)}`}
        />
      }
      value={`${Math.round(v * 100)}%`}
    />
  );
}
