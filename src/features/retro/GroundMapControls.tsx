import { useState } from "react";
import { chosenCraft, toggleCraft } from "../../core/links/craftChoice";
import type { CraftInfo } from "../../core/links/types";
import { CheckList, CheckRow, ChipRow } from "../../ui/CheckList";
import { type GroundMapPrefs, type Place, chooseAll, toggleId } from "./groundMap";

/** What the ground track map marks: craft on the surface, launch sites and waypoints, and the trail. */
export function GroundMapControls(props: {
  prefs: GroundMapPrefs;
  onChange: (p: Partial<GroundMapPrefs>) => void;
  /** Craft on this body's surface, other than the one followed. */
  craft: CraftInfo[];
  places: Place[];
  colorOf: (c: CraftInfo) => string;
  placeColor: (p: Place) => string;
  /** A link that can list craft and waypoints is connected. */
  canList: boolean;
  onClearTrail: () => void;
}) {
  const { prefs, onChange, craft, places, colorOf, placeColor, canList } = props;
  const [open, setOpen] = useState(false);
  const chosen = chosenCraft(prefs.craft, craft);
  const shown = chosen.length + places.filter((p) => prefs.places.includes(p.id)).length;
  return (
    <>
      <ChipRow>
        <button type="button" className={`chip ${open ? "on" : ""}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          {`SURFACE (${shown}) ${open ? "▴" : "▾"}`}
        </button>
        <button type="button" className={`chip ${prefs.biomes ? "on" : ""}`} aria-pressed={prefs.biomes} title="Colour the map by biome (needs kRPC)" onClick={() => onChange({ biomes: !prefs.biomes })}>
          BIOMES
        </button>
        <button type="button" className={`chip ${prefs.trail ? "on" : ""}`} aria-pressed={prefs.trail} onClick={() => onChange({ trail: !prefs.trail })}>
          TRAIL
        </button>
        <button type="button" className="chip" title="Forget the path flown so far" onClick={props.onClearTrail}>
          CLEAR TRAIL
        </button>
      </ChipRow>
      {open && (
        <CheckList label="Craft and places on the map">
          {craft.map((c) => (
            <CheckRow
              key={c.id}
              color={colorOf(c)}
              checked={chosen.includes(c)}
              onToggle={() => onChange({ craft: toggleCraft(prefs.craft, craft, c) })}
              name={c.name}
              detail={`${c.type} · ${c.situation}`}
            />
          ))}
          {places.map((p) => (
            <CheckRow
              key={p.id}
              color={placeColor(p)}
              checked={prefs.places.includes(p.id)}
              onToggle={() => onChange({ places: toggleId(prefs.places, p.id) })}
              name={p.name}
              detail={p.kind === "site" ? "LAUNCH SITE" : "WAYPOINT"}
            />
          ))}
          {!canList && <div className="dim">CRAFT AND WAYPOINTS NEED THE KRPC LINK (LINK DIALOG)</div>}
          {canList && !craft.length && <div className="dim">NO OTHER CRAFT ON THIS SURFACE</div>}
          {craft.length + places.length > 1 && (
            <div className="chip-row">
              <button type="button" className="chip" onClick={() => onChange(chooseAll(prefs, craft, places, true))}>
                ALL
              </button>
              <button type="button" className="chip" onClick={() => onChange(chooseAll(prefs, craft, places, false))}>
                NONE
              </button>
            </div>
          )}
        </CheckList>
      )}
    </>
  );
}
