import type { CommandSink, TargetDirectory, TargetInfo, TelemetrySource, TelemetryValues } from "../types";

/**
 * Targets through Telemachus: celestial bodies only. Telemachus lists bodies (`b.number`, `b.name[i]`) and
 * targets one by its index (`tar.setTargetBody[i]`), but it can't list vessels by name, so vessels need kRPC.
 */
export class TelemachusTargets implements TargetDirectory {
  constructor(
    private readonly link: TelemetrySource & CommandSink,
    private readonly timeoutMs = 3000,
  ) {}

  async listTargets(): Promise<TargetInfo[]> {
    const n = Number((await readOnce(this.link, ["b.number"], this.timeoutMs))["b.number"]);
    if (!Number.isInteger(n) || n <= 0) return [];
    const keys = Array.from({ length: Math.min(n, 200) }, (_, i) => `b.name[${i}]`);
    const names = await readOnce(this.link, keys, this.timeoutMs);
    return keys
      .map((k, i): TargetInfo | null => (typeof names[k] === "string" && names[k] ? { id: `body:${i}`, name: names[k] as string, kind: "body", detail: "" } : null))
      .filter((t): t is TargetInfo => t !== null)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async setTarget(id: string): Promise<void> {
    const i = /^body:(\d+)$/.exec(id)?.[1];
    if (i === undefined) throw new Error("Telemachus can only target bodies (vessels need kRPC)");
    const r = await this.link.run(`tar.setTargetBody[${i}]`);
    if (r.error) throw new Error(r.error);
  }
}

/** Subscribe to `keys` until each has a value (or the timeout passes), then let go. */
export function readOnce(source: TelemetrySource, keys: readonly string[], timeoutMs: number): Promise<TelemetryValues> {
  return new Promise((resolve) => {
    const got: TelemetryValues = {};
    let release: (() => void) | null = null;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      stop();
      release?.();
      resolve(got);
    };
    const timer = setTimeout(finish, timeoutMs);
    const stop = source.onValues((v) => {
      for (const k of keys) if (k in v) got[k] = v[k];
      if (keys.every((k) => k in got)) finish();
    });
    release = source.subscribe(keys);
    if (done) release(); // values arrived while subscribing
  });
}
