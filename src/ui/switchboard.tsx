import { useMemo, useState } from "react";
import { K } from "../api/keys";
import {
  type Folder,
  type SortKey,
  addFolder,
  assignPart,
  buildFolders,
  moveFolder,
  newFolderId,
  removeFolder,
  renameFolder,
  setAllCollapsed,
  setSort,
  toggleFolder,
} from "../parts/folders";
import { useBoardLayout } from "../state/boardLayout";
import { type SwitchboardKind, boardOwners } from "../../shared/ops/roles";
import { type PartCommand, type PartInfo, partLabel, totals } from "../../shared/parts/types";
import { canOperate, useDifficulty, useMyRole, useOps, useRoles } from "../state/ops";
import { partCommand, rates, useParts, usePartsPolling } from "../state/parts";
import { useMC, useTelemetry } from "../state/store";
import { Panel } from "./components";

/**
 * Switchboard: the followed craft's parts for one system, with the switches a crew can actually work in KSP —
 * resource flow (isolating a bank or tank), crossfeed, transfers, panels, wheels, antennas, converters and
 * Kerbalism processes. Tools, not a repair button: faults are diagnosed and worked around with these.
 *
 * Difficulty HARD hides each part's level, so faults have to be found by isolation tests against the totals.
 */

const LIFE = ["Food", "Water", "Oxygen", "CarbonDioxide", "Nitrogen", "WasteWater", "Waste", "Ammonia", "Hydrogen", "Shielding"];

export const BOARD: Record<SwitchboardKind, { title: string; resources: string[]; hint: string }> = {
  power: { title: "POWER SWITCHBOARD", resources: ["ElectricCharge"], hint: "Flow off isolates a bank from the bus. Watch the rate: charge falling faster than the loads explain is a symptom." },
  propellant: { title: "PROPELLANT SWITCHBOARD", resources: ["LiquidFuel", "Oxidizer", "MonoPropellant", "XenonGas"], hint: "Flow off locks a tank. Transfers move propellant between tanks; crossfeed links stages." },
  comms: { title: "COMMS SWITCHBOARD", resources: [], hint: "Antennas: extend or retract. Signal strength comes from KSP's CommNet." },
  life: { title: "LIFE SUPPORT (KERBALISM)", resources: LIFE, hint: "Kerbalism resources and processes. Rising CO₂ or falling O₂ faster than the crew explains is a symptom." },
};

const fmt = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(2)}k` : Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1));
const fmtRate = (v: number | undefined) => (v === undefined ? "—" : `${v >= 0 ? "+" : "−"}${Math.abs(v) < 0.1 ? Math.abs(v).toFixed(3) : Math.abs(v).toFixed(2)}/s`);
const short = (n: string) => n.replace("ElectricCharge", "EC").replace("LiquidFuel", "LF").replace("Oxidizer", "OX").replace("MonoPropellant", "MONO").replace("CarbonDioxide", "CO₂").replace("XenonGas", "XE");

function relevant(kind: SwitchboardKind, p: PartInfo, resources: string[]): boolean {
  const hasRes = p.resources.some((r) => resources.includes(r.name) && r.max > 0);
  switch (kind) {
    case "power":
      return hasRes || !!p.solar || !!p.converters?.length || !!p.wheel || !!p.light || !!p.radiator || (!!p.processes?.length && !p.resources.some((r) => LIFE.includes(r.name)));
    case "propellant":
      return hasRes || !!p.engine || !!p.crossfeed;
    case "comms":
      return !!p.antenna;
    case "life":
      return hasRes || !!p.processes?.length;
  }
}

type Run = (key: string, cmd: PartCommand) => Promise<void>;

export function Switchboard(props: { kind: SwitchboardKind; span?: number }) {
  usePartsPolling();
  const { kind } = props;
  const board = BOARD[kind];
  const parts = useParts((s) => s.parts);
  const error = useParts((s) => s.error);
  const history = useParts((s) => s.history);
  const krpc = useMC((s) => s.krpcLink);
  const [craftName] = useTelemetry([K.name] as const);
  const difficulty = useDifficulty();
  const role = useMyRole();
  const roles = useRoles();
  const owners = boardOwners(roles, kind).join("/") || "ANY COMMANDING ROLE";
  const roster = useOps((s) => s.pub?.roster);
  const allowed = canOperate(kind, role, roster, roles);
  const hard = difficulty === "hard";
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [layout, edit] = useBoardLayout(kind, typeof craftName === "string" ? craftName : "");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);

  const shown = useMemo(() => parts.filter((p) => relevant(kind, p, board.resources)), [parts, kind, board.resources]);
  const folders = useMemo(() => buildFolders(kind, shown, layout, board.resources, hard), [kind, shown, layout, board.resources, hard]);
  const present = board.resources.filter((r) => parts.some((p) => p.resources.some((x) => x.name === r && x.max > 0)));
  const rate = rates(history);

  const run: Run = async (key, cmd) => {
    setBusy(key);
    setMsg(null);
    const err = await partCommand(cmd, kind);
    setBusy(null);
    if (err) setMsg(err);
  };
  const ctx: ItemCtx = { kind, allowed, busy, hard, run, owners };

  const drop = (folderId: string) => (e: React.DragEvent) => {
    e.preventDefault();
    setDropOn(null);
    const label = e.dataTransfer.getData("application/x-mc-part");
    if (label) edit((l) => assignPart(l, label, folderId));
  };

  return (
    <Panel title={board.title} className={`span-${props.span ?? 8}`} hazard>
      {krpc !== "open" ? (
        <div className="screen amber">SWITCHBOARDS NEED THE KRPC LINK (LINK → ENABLE KRPC).</div>
      ) : error ? (
        <div className="screen amber">{error}</div>
      ) : (
        <>
          {present.length > 0 && (
            <div className="sb-totals">
              {present.map((r) => {
                const t = totals(parts, r);
                return (
                  <div key={r} className="sb-total">
                    <span className="sb-total-name">{short(r)}</span>
                    <b>{fmt(t.amount)}</b>
                    <span className="dim">/ {fmt(t.max)}</span>
                    <span className={`sb-rate ${(rate[r] ?? 0) < -0.005 ? "neg" : (rate[r] ?? 0) > 0.005 ? "pos" : ""}`}>{fmtRate(rate[r])}</span>
                    {t.isolated > 0 && !hard && <span className="sb-iso">ISOLATED {fmt(t.isolated)}</span>}
                  </div>
                );
              })}
              {hard && <span className="sb-hard">HARD: PART LEVELS HIDDEN</span>}
            </div>
          )}
          {shown.length === 0 ? (
            <div className="screen dim">NO {kind.toUpperCase()} PARTS ON THIS CRAFT{parts.length === 0 ? " (OR NO PARTS MODEL)" : ""}.</div>
          ) : (
            <>
              <div className="sb-toolbar">
                <span className="sb-res-name">SORT</span>
                <div className="sb-seg" role="group" aria-label="Sort parts">
                  {(["vessel", "name", "level"] as SortKey[]).map((k) => (
                    <button
                      key={k}
                      className={layout.sort === k ? "on" : ""}
                      aria-pressed={layout.sort === k}
                      disabled={k === "level" && hard}
                      title={k === "level" && hard ? "Levels are hidden on HARD" : k === "level" ? "Emptiest first" : undefined}
                      onClick={() => edit((l) => setSort(l, k))}
                    >
                      {k === "vessel" ? "CRAFT ORDER" : k === "name" ? "NAME" : "LEVEL"}
                    </button>
                  ))}
                </div>
                <span className="sb-toolbar-gap" />
                <button
                  className="sb-tool"
                  onClick={() => {
                    const id = newFolderId();
                    edit((l) => addFolder(l, "NEW FOLDER", id));
                    setRenaming(id);
                  }}
                >
                  + FOLDER
                </button>
                <button className="sb-tool" onClick={() => edit((l) => setAllCollapsed(l, folders.map((f) => f.id), false))}>
                  EXPAND ALL
                </button>
                <button className="sb-tool" onClick={() => edit((l) => setAllCollapsed(l, folders.map((f) => f.id), true))}>
                  COLLAPSE ALL
                </button>
              </div>
              <div className="sb-list">
                {folders.map((f) => {
                  const open = !layout.collapsed[f.id];
                  const locked = f.parts.reduce((n, p) => n + p.resources.filter((r) => board.resources.includes(r.name) && r.max > 0 && !r.enabled).length, 0);
                  const sum = present.map((r) => ({ r, ...totals(f.parts, r) })).filter((t) => t.max > 0 || t.isolated > 0);
                  const ci = layout.folders.findIndex((x) => x.id === f.id);
                  return (
                    <section
                      key={f.id}
                      className={`sb-folder ${f.auto ? "auto" : "custom"} ${dropOn === f.id ? "drop" : ""}`}
                      onDragOver={(e) => {
                        if (e.dataTransfer.types.includes("application/x-mc-part")) {
                          e.preventDefault();
                          setDropOn(f.id);
                        }
                      }}
                      onDragLeave={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropOn(null);
                      }}
                      onDrop={drop(f.id)}
                    >
                      <header className="sb-folder-head">
                        {renaming === f.id ? (
                          <input
                            className="sb-rename"
                            autoFocus
                            defaultValue={f.name}
                            aria-label="Folder name"
                            onFocus={(e) => e.target.select()}
                            onBlur={(e) => {
                              edit((l) => renameFolder(l, f.id, e.target.value.toUpperCase()));
                              setRenaming(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                              if (e.key === "Escape") setRenaming(null);
                            }}
                          />
                        ) : (
                          <button className="sb-folder-toggle" aria-expanded={open} onClick={() => edit((l) => toggleFolder(l, f.id))}>
                            <span className="sb-chev">{open ? "▾" : "▸"}</span>
                            <span className="sb-folder-name">{f.name}</span>
                            <span className="sb-folder-count">{f.parts.length}</span>
                          </button>
                        )}
                        <span className="sb-folder-sum">
                          {!hard &&
                            sum.map((t) => (
                              <span key={t.r}>
                                {short(t.r)} {fmt(t.amount)}/{fmt(t.max)}
                              </span>
                            ))}
                          {locked > 0 && <span className="sb-iso">{locked} LOCKED</span>}
                        </span>
                        {!f.auto && renaming !== f.id && (
                          <span className="sb-folder-tools">
                            <button title="Rename" aria-label={`Rename ${f.name}`} onClick={() => setRenaming(f.id)}>
                              ✎
                            </button>
                            <button title="Move up" aria-label={`Move ${f.name} up`} disabled={ci === 0} onClick={() => edit((l) => moveFolder(l, f.id, -1))}>
                              ▲
                            </button>
                            <button title="Move down" aria-label={`Move ${f.name} down`} disabled={ci === layout.folders.length - 1} onClick={() => edit((l) => moveFolder(l, f.id, 1))}>
                              ▼
                            </button>
                            <button title="Delete folder (its parts go back to their own groups)" aria-label={`Delete ${f.name}`} onClick={() => edit((l) => removeFolder(l, f.id))}>
                              ✕
                            </button>
                          </span>
                        )}
                      </header>
                      {open && (
                        <div className="sb-folder-body">
                          {f.parts.length === 0 && <div className="sb-empty">EMPTY: DRAG PARTS HERE, OR PICK THIS FOLDER IN A PART'S FOLDER MENU.</div>}
                          {f.parts.map((p) => (
                            <PartCard key={p.id} p={p} ctx={ctx} folders={folders} folderId={f.id} onMove={(to) => edit((l) => assignPart(l, partLabel(p), to))} />
                          ))}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            </>
          )}
          {present.length > 0 && <TransferForm parts={parts} resources={present} disabled={!allowed} run={run} />}
          {msg && <div className="screen amber">{msg}</div>}
          <p className="dim sb-hint">
            {board.hint} Folders and sorting are yours alone (saved in this browser).
            {!allowed && ` READ ONLY: ${owners} WORKS THIS BOARD.`}
          </p>
        </>
      )}
    </Panel>
  );
}

interface ItemCtx {
  kind: SwitchboardKind;
  allowed: boolean;
  busy: string | null;
  hard: boolean;
  run: Run;
  owners: string;
}

/** One line item, always four fixed columns: label · gauge · value · switch, so every row lines up. */
function Item(props: { label: string; gauge?: React.ReactNode; value?: React.ReactNode; control?: React.ReactNode; locked?: boolean }) {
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

function PartCard(props: { p: PartInfo; ctx: ItemCtx; folders: Folder[]; folderId: string; onMove: (folderId: string) => void }) {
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
  const items: React.ReactNode[] = [];
  for (const r of p.resources.filter((x) => board.resources.includes(x.name) && x.max > 0)) {
    const pct = Math.max(0, Math.min(100, (r.amount / r.max) * 100));
    items.push(
      <Item
        key={`r:${r.name}`}
        label={short(r.name)}
        locked={!r.enabled}
        gauge={hard ? <span className="dim">——</span> : <span className={`sb-bar ${pct < 15 ? "low" : ""}`}><span style={{ width: `${pct}%` }} /></span>}
        value={hard ? "" : fmt(r.amount)}
        control={sw(`${p.id}:${r.name}`, r.enabled, r.enabled ? "FLOW" : "LOCKED", { op: "flow", part: p.id, resource: r.name, enabled: !r.enabled }, r.enabled ? "green" : "red")}
      />,
    );
  }
  if (kind === "power") {
    if (p.solar)
      items.push(
        <Item
          key="solar"
          label="SOLAR"
          value={hard ? "" : `${p.solar.energyFlow.toFixed(2)}/s`}
          control={p.solar.deployable ? sw(`${p.id}:solar`, p.solar.deployed, p.solar.deployed ? "EXTENDED" : "RETRACTED", { op: "solar", part: p.id, deployed: !p.solar.deployed }) : <span className="dim">FIXED</span>}
        />,
      );
    p.converters?.forEach((c, i) =>
      items.push(<Item key={`c${i}`} label={c.name.toUpperCase()} control={sw(`${p.id}:conv${i}`, c.active, c.active ? "RUNNING" : "STOPPED", { op: "converter", part: p.id, index: i, active: !c.active })} />),
    );
    if (p.wheel) items.push(<Item key="wheel" label="REACTION WHEEL" control={sw(`${p.id}:wheel`, p.wheel.active, p.wheel.active ? "ON" : "OFF", { op: "wheel", part: p.id, active: !p.wheel.active })} />);
    if (p.light) items.push(<Item key="light" label="LIGHT" control={sw(`${p.id}:light`, p.light.active, p.light.active ? "ON" : "OFF", { op: "light", part: p.id, active: !p.light.active }, "amber")} />);
    if (p.radiator?.deployable)
      items.push(<Item key="rad" label="RADIATOR" control={sw(`${p.id}:rad`, p.radiator.deployed, p.radiator.deployed ? "EXTENDED" : "RETRACTED", { op: "radiator", part: p.id, deployed: !p.radiator.deployed })} />);
  }
  if (kind === "life" || (kind === "power" && !p.resources.some((r) => LIFE.includes(r.name))))
    p.processes?.forEach((pr) =>
      items.push(
        <Item key={`pr:${pr.name}`} label={pr.name.toUpperCase()} control={sw(`${p.id}:proc:${pr.name}`, pr.running, pr.running ? "RUNNING" : "STOPPED", { op: "process", part: p.id, name: pr.name, running: !pr.running })} />,
      ),
    );
  if (kind === "propellant" && p.engine) {
    const eng = p.engine;
    items.push(<Item key="eng" label="ENGINE" control={sw(`${p.id}:eng`, eng.active, eng.active ? "ACTIVE" : "SHUTDOWN", { op: "engine", part: p.id, active: !eng.active })} />);
    if (eng.gimballed)
      items.push(
        <Item key="gim" label="GIMBAL" control={sw(`${p.id}:gim`, !eng.gimbalLocked, eng.gimbalLocked ? "LOCKED" : "FREE", { op: "gimbalLock", part: p.id, locked: !eng.gimbalLocked }, eng.gimbalLocked ? "red" : "green")} />,
      );
    items.push(<ThrustLimit key="lim" p={p} ctx={ctx} />);
  }
  if (kind === "propellant" && p.crossfeed)
    items.push(<Item key="cf" label="CROSSFEED" control={sw(`${p.id}:cf`, p.crossfeed.enabled, p.crossfeed.enabled ? "ON" : "OFF", { op: "crossfeed", part: p.id, enabled: !p.crossfeed.enabled })} />);
  if (kind === "comms" && p.antenna)
    items.push(
      <Item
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

function ThrustLimit(props: { p: PartInfo; ctx: ItemCtx }) {
  const { p, ctx } = props;
  const [v, setV] = useState(p.engine!.thrustLimit);
  const apply = () => void ctx.run(`${p.id}:lim`, { op: "thrustLimit", part: p.id, value: v });
  return (
    <Item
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

function TransferForm(props: { parts: PartInfo[]; resources: string[]; disabled: boolean; run: (key: string, cmd: PartCommand) => Promise<void> }) {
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
            {short(r)}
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
      <input value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))} inputMode="decimal" aria-label="Amount" style={{ width: 64 }} />
      <button className="sb-sw on green" type="submit" disabled={!ok}>
        MOVE
      </button>
    </form>
  );
}
