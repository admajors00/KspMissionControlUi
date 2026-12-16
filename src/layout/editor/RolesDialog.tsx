import { useState } from "react";
import { BOARD_TITLES, BOARDS, OBSERVER, type RoleDef, roleIdFrom, sanitizeRoles, type SwitchboardKind } from "../../../shared/ops/roles";
import { useOps, useRoles, useServices } from "../../app/hooks";
import { BUILTIN_CONFIG } from "../../core/layout/builtin";
import { PushButton } from "../../ui/components";
import { closeDialog } from "../editorState";
import { EditorDialog } from "./EditorDialog";
import { useGamePc } from "./useGamePc";

const BOARD_SHORT: Record<SwitchboardKind, string> = { power: "PWR", propellant: "PROP", comms: "COMM", life: "LIFE" };

const PERMS: { key: "command" | "lead" | "vote" | "simsup" | "hidden" | "allTabs"; label: string; help: string }[] = [
  { key: "command", label: "COMMAND", help: "Send commands to the craft: buttons, switches, throttle, keyboard flying and driving" },
  { key: "lead", label: "LEAD", help: "Call polls, edit flight rules, start/reset the mission (with no lead role present, any voting role may)" },
  { key: "vote", label: "VOTE", help: "Answer Go/No-Go polls" },
  { key: "simsup", label: "SIMSUP", help: "Run the fault engine and see fault details" },
  { key: "hidden", label: "HIDDEN", help: "Left off the roster the rest of the team sees" },
  { key: "allTabs", label: "ALL TABS", help: "Sees every tab, even tabs open only to other roles (single player)" },
];

/** Who may do what. Read only except on the game PC. */
export function RolesDialog() {
  const { ops } = useServices();
  const live = useRoles();
  const connected = useOps((s) => s.connected);
  const local = useGamePc();
  const editable = connected && local;
  const [draft, setDraft] = useState<RoleDef[]>(() => structuredClone(live));
  const [err, setErr] = useState<string | null>(null);
  const lastError = useOps((s) => s.lastError);
  const patch = (i: number, p: Partial<RoleDef>) => setDraft((d) => d.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const perm = (i: number, k: keyof RoleDef["perms"], v: unknown) => setDraft((d) => d.map((r, j) => (j === i ? { ...r, perms: { ...r.perms, [k]: v } } : r)));
  const move = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const j = i + dir;
      if (j < 0 || j >= d.length) return d;
      const n = [...d];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  return (
    <EditorDialog title="ROLES & PERMISSIONS" wide>
      <p className="dim" style={{ fontSize: 12, margin: 0 }}>
        {editable
          ? "CHANGES APPLY TO EVERYONE AT ONCE AND ARE SAVED TO config/default-ui.json."
          : connected
            ? "READ ONLY: ROLES CAN ONLY BE CHANGED FROM A BROWSER ON THE GAME PC."
            : "READ ONLY: NO MISSION OPS HUB (RUN npm run dev ON THE GAME PC AND OPEN THE PAGE THERE)."}
      </p>
      <div className="roles-table" role="table" aria-label="Roles">
        <div className="roles-row head" role="row">
          <span>NAME</span>
          <span>DESCRIPTION</span>
          {PERMS.map((p) => (
            <span key={p.key} title={p.help}>
              {p.label}
            </span>
          ))}
          <span title="Switchboards this role works">BOARDS</span>
          <span />
        </div>
        {draft.map((r, i) => (
          <div className="roles-row" role="row" key={r.id}>
            <input value={r.name} disabled={!editable} maxLength={24} onChange={(e) => patch(i, { name: e.target.value.toUpperCase() })} aria-label={`Name of ${r.id}`} title={`id ${r.id}`} />
            <input value={r.description} disabled={!editable} maxLength={120} onChange={(e) => patch(i, { description: e.target.value })} aria-label={`Description of ${r.name}`} />
            {PERMS.map((p) => (
              <input key={p.key} type="checkbox" disabled={!editable} checked={r.perms[p.key]} onChange={(e) => perm(i, p.key, e.target.checked)} aria-label={`${r.name} ${p.label}`} title={p.help} />
            ))}
            <span className="roles-boards">
              {BOARDS.map((b: SwitchboardKind) => (
                <label key={b} title={BOARD_TITLES[b]}>
                  <input type="checkbox" disabled={!editable} checked={r.perms.boards.includes(b)} onChange={(e) => perm(i, "boards", e.target.checked ? [...r.perms.boards, b] : r.perms.boards.filter((x) => x !== b))} />
                  {BOARD_SHORT[b]}
                </label>
              ))}
            </span>
            <span className="roles-tools">
              <button type="button" disabled={!editable || i === 0} onClick={() => move(i, -1)} aria-label={`Move ${r.name} up`}>
                ▲
              </button>
              <button type="button" disabled={!editable || i === draft.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${r.name} down`}>
                ▼
              </button>
              <button type="button" disabled={!editable || r.id === OBSERVER} onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} aria-label={`Delete ${r.name}`} title={r.id === OBSERVER ? "The fallback role can't be deleted" : "Delete role (members move to OBSERVER)"}>
                ✕
              </button>
            </span>
          </div>
        ))}
      </div>
      {(err || lastError) && <div className="screen amber">{err ?? lastError}</div>}
      <div className="row">
        <PushButton
          label="+ ROLE"
          disabled={!editable}
          onPress={() => {
            const name = prompt("Name of the new role?", "PAYLOAD 2")?.trim().toUpperCase();
            if (!name) return;
            setDraft((d) => {
              const role: RoleDef = { id: roleIdFrom(name, d.map((r) => r.id)), name, description: "", perms: { command: true, lead: false, vote: true, simsup: false, hidden: false, boards: [], allTabs: false } };
              const obs = d.findIndex((r) => r.id === OBSERVER);
              return obs < 0 ? [...d, role] : [...d.slice(0, obs), role, ...d.slice(obs)];
            });
          }}
        />
        <PushButton label="FACTORY ROLES" disabled={!editable} onPress={() => setDraft(structuredClone(BUILTIN_CONFIG.roles))} />
        <span className="edit-sep" />
        <PushButton label={editable ? "CANCEL" : "CLOSE"} onPress={closeDialog} />
        {editable && (
          <button
            className="pb amber-face"
            onClick={() => {
              const clean = sanitizeRoles(draft);
              if (!clean.some((r) => r.perms.lead)) {
                if (!confirm("No role has LEAD: anyone who votes will be able to call polls. Apply anyway?")) return;
              }
              setErr(null);
              ops.send({ t: "roles.set", roles: clean });
              closeDialog();
            }}
          >
            <span className="pip" />
            APPLY TO EVERYONE
          </button>
        )}
      </div>
    </EditorDialog>
  );
}
