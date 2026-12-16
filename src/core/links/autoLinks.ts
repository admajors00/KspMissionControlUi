/**
 * The optional links (kRPC, JRTI) switch themselves on when the game answers on them, until the operator picks
 * in the LINK dialog. A setting with `auto` set has never been picked: its checkbox follows whether the link can be
 * made. Pure logic: the probes and the switching are passed in (see core/services/AutoLinks.ts for the wiring).
 */

export interface AutoLink {
  /** True until the operator changes this link's checkbox in the LINK dialog. */
  auto: boolean | undefined;
  enabled: boolean;
  /** The link is enabled and working now: nothing to find out. */
  working: boolean;
  /** Can the link be made? Resolves false on failure or timeout, never rejects. */
  probe(): Promise<boolean>;
  /** Turn the link on or off (saved, and the LINK dialog's checkbox follows). */
  setEnabled(on: boolean): void;
}

/** The new enabled state for an auto link that is or isn't reachable, or null for no change. */
export function decide(auto: boolean | undefined, enabled: boolean, reachable: boolean): boolean | null {
  if (!auto || reachable === enabled) return null;
  return reachable;
}

/**
 * Probe every auto link (all at once) and switch the ones whose reachability changed. `current` is read again
 * after the probes, so a choice made meanwhile in the LINK dialog wins.
 */
export async function autoEnable(current: () => AutoLink[]): Promise<void> {
  const before = current();
  const results = await Promise.all(before.map((l) => (l.auto && !l.working ? l.probe() : Promise.resolve(null))));
  const after = current();
  results.forEach((reachable, i) => {
    const l = after[i];
    if (reachable === null || !l || l.working) return;
    const next = decide(l.auto, l.enabled, reachable);
    if (next !== null) l.setEnabled(next);
  });
}

/** Can a WebSocket be opened at `url`? Opens and closes it straight away (no kRPC handshake, so no in-game prompt). */
export function probeWebSocket(url: string, timeoutMs = 3000, Ws: typeof WebSocket = WebSocket): Promise<boolean> {
  return new Promise((resolve) => {
    let ws: WebSocket;
    try {
      ws = new Ws(url);
    } catch {
      resolve(false);
      return;
    }
    const done = (ok: boolean) => {
      clearTimeout(timer);
      ws.onopen = ws.onerror = ws.onclose = null;
      try {
        ws.close();
      } catch {
        /* already closed */
      }
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    ws.onopen = () => done(true);
    ws.onerror = () => done(false);
    ws.onclose = () => done(false);
  });
}
