import { useCallback, useEffect, useState } from "react";
import { useLinkState, useNamedTelemetry, useServices, useSession, useSignal } from "../../app/hooks";
import { K } from "../../core/api/keys";
import { KRPC } from "../../core/links/ids";
import type { TargetInfo } from "../../core/links/types";

/** Choose the target among the vessels (kRPC) and bodies the links know. */
export function TargetPicker() {
  const { canCommand } = useSignal();
  const { session, commands } = useServices();
  const { name } = useNamedTelemetry({ name: K.tarName });
  const tarName = typeof name === "string" ? name : undefined;
  const [targets, setTargets] = useState<TargetInfo[]>([]);
  const [busy, setBusy] = useState(false);
  // Reload the list when a link comes or goes (kRPC adds craft), and each time the list is opened.
  const gen = useSession((s) => s.gen);
  const links = useSession((s) => s.links);
  const krpcLink = useLinkState(KRPC);
  const refresh = useCallback(() => {
    void (session.targets()?.listTargets() ?? Promise.resolve([])).then(setTargets, () => setTargets([]));
  }, [session]);
  useEffect(refresh, [refresh, gen, links, krpcLink]);
  const current = targets.find((t) => t.name === tarName);
  const vessels = targets.filter((t) => t.kind === "vessel");
  const bodies = targets.filter((t) => t.kind === "body");
  const pick = async (id: string) => {
    const t = targets.find((x) => x.id === id);
    if (!t) return;
    setBusy(true);
    await commands.setTarget(t);
    setBusy(false);
  };
  return (
    <label className="field">
      SET TARGET
      <select value={current?.id ?? ""} disabled={!canCommand || busy || targets.length === 0} onFocus={refresh} onChange={(e) => void pick(e.target.value)}>
        <option value="">{targets.length === 0 ? "NO TARGETS (NO LINK)" : tarName && !current ? tarName.toUpperCase() : "— CHOOSE —"}</option>
        {vessels.length > 0 && (
          <optgroup label="VESSELS">
            {vessels.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name.toUpperCase()}
                {t.detail ? ` (${t.detail.toUpperCase()})` : ""}
              </option>
            ))}
          </optgroup>
        )}
        {bodies.length > 0 && (
          <optgroup label={krpcLink === "open" ? "BODIES" : "BODIES (VESSELS NEED KRPC)"}>
            {bodies.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name.toUpperCase()}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
}
