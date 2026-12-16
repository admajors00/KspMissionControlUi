import { useEffect, useState } from "react";
import { useOps, useServices } from "../../app/hooks";

/** Is this browser on the game PC? (Ops hub says so, else the dev server's whoami.) */
export function useGamePc(): boolean {
  const { layout } = useServices();
  const opsLocal = useOps((s) => s.local);
  const [local, setLocal] = useState(false);
  useEffect(() => {
    let live = true;
    void layout.whoAmI().then((w) => live && setLocal(w.local));
    return () => {
      live = false;
    };
  }, [layout]);
  return opsLocal || local;
}
