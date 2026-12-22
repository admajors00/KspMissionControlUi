import { useState } from "react";
import type { BodyInfo, CraftInfo } from "../../core/links/types";
import { type MapPrefs, bodyTree, chosenCraft, toggleCraft } from "./systemMap";

/** Colours for other craft: none is the followed craft's green or its ground track's amber. */
const COLORS = ["#ff7ad9", "#5cc8ff", "#ffe066", "#b48cff", "#ff8f6b", "#5ff0d8", "#d7ff8a", "#ffb3c7"];
export const craftColor = (list: readonly CraftInfo[], c: CraftInfo) => COLORS[list.indexOf(c) % COLORS.length];

/** What the map shows: its centre, the bodies, and which craft. */
export function MapControls(props: {
  prefs: MapPrefs;
  onChange: (p: Partial<MapPrefs>) => void;
  bodies: BodyInfo[];
  /** Craft other than the one in use. */
  craft: CraftInfo[];
  /** The craft in use, and the body it's at. */
  name: string;
  home: string;
  /** A link that can list craft is connected. */
  canList: boolean;
}) {
  const { prefs, onChange, bodies, craft, name, home, canList } = props;
  const [open, setOpen] = useState(false);
  const chosen = chosenCraft(prefs.craft, craft);
  const shown = chosen.length + (prefs.mine ? 1 : 0);
  return (
    <>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <select className="chip" aria-label="Body at the centre of the map" value={prefs.centre} onChange={(e) => onChange({ centre: e.target.value })}>
          <option value="">{`CENTRE: CRAFT'S BODY${home && ` (${home.toUpperCase()})`}`}</option>
          {prefs.centre && !bodies.some((b) => b.name === prefs.centre) && <option value={prefs.centre}>{prefs.centre.toUpperCase()}</option>}
          {bodyTree(bodies).map((b) => (
            <option key={b.name} value={b.name}>
              {"\u2003".repeat(b.depth) + b.name.toUpperCase()}
            </option>
          ))}
        </select>
        <button type="button" className={`chip ${prefs.bodies ? "on" : ""}`} aria-pressed={prefs.bodies} onClick={() => onChange({ bodies: !prefs.bodies })}>
          BODIES
        </button>
        <button type="button" className={`chip ${open ? "on" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          {`CRAFT (${shown}) ${open ? "▴" : "▾"}`}
        </button>
      </div>
      {open && (
        <div role="group" aria-label="Craft on the map" style={{ maxHeight: 180, overflowY: "auto", fontSize: 15, textShadow: "none" }}>
          <Row color="#33ff66" checked={prefs.mine} onToggle={() => onChange({ mine: !prefs.mine })} name={name || "THIS CRAFT"} detail="CURRENT CRAFT" />
          {craft.map((c) => (
            <Row
              key={c.id}
              color={craftColor(craft, c)}
              checked={chosen.includes(c)}
              onToggle={() => onChange({ craft: toggleCraft(prefs.craft, craft, c) })}
              name={c.name}
              detail={`${c.type} · ${c.body} · ${c.situation}`}
            />
          ))}
          {!canList && <div className="dim">OTHER CRAFT NEED THE KRPC LINK (LINK DIALOG)</div>}
          {canList && !craft.length && <div className="dim">NO OTHER CRAFT IN FLIGHT</div>}
          {craft.length > 1 && (
            <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
              <button type="button" className="chip" onClick={() => onChange({ craft: craft.map(({ id, name }) => ({ id, name })) })}>ALL</button>
              <button type="button" className="chip" onClick={() => onChange({ craft: [] })}>NONE</button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

function Row(p: { color: string; checked: boolean; onToggle: () => void; name: string; detail: string }) {
  return (
    <label style={{ display: "flex", gap: 8, alignItems: "baseline", cursor: "pointer" }}>
      <input type="checkbox" checked={p.checked} onChange={p.onToggle} />
      <span style={{ color: p.color }}>{p.name.toUpperCase()}</span>
      <span className="dim">{p.detail.toUpperCase()}</span>
    </label>
  );
}
