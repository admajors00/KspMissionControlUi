import { useState } from "react";
import type { BodyInfo, CraftInfo } from "../../core/links/types";
import { CheckList, CheckRow, ChipRow, markerColor } from "../../ui/CheckList";
import { chosenCraft, toggleCraft } from "../../core/links/craftChoice";
import { type MapPrefs, bodyTree } from "./systemMap";

export const craftColor = (list: readonly CraftInfo[], c: CraftInfo) => markerColor(list.indexOf(c));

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
      <ChipRow>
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
      </ChipRow>
      {open && (
        <CheckList label="Craft on the map">
          <CheckRow color="#33ff66" checked={prefs.mine} onToggle={() => onChange({ mine: !prefs.mine })} name={name || "THIS CRAFT"} detail="CURRENT CRAFT" />
          {craft.map((c) => (
            <CheckRow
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
            <div className="chip-row">
              <button type="button" className="chip" onClick={() => onChange({ craft: craft.map(({ id, name }) => ({ id, name })) })}>ALL</button>
              <button type="button" className="chip" onClick={() => onChange({ craft: [] })}>NONE</button>
            </div>
          )}
        </CheckList>
      )}
    </>
  );
}
