import { createStore } from "zustand/vanilla";
import { defineService } from "../../app/services";
import { CMD, K } from "../../core/api/keys";
import { action, asNumber } from "../../core/api/protocol";
import type { CommandLog } from "../../core/services/CommandLog";
import type { CommandService } from "../../core/services/CommandService";
import type { GameSession } from "../../core/services/GameSession";
import type { TelemetryCache } from "../../core/services/TelemetryCache";
import { nodesOf, warpIndexFor, warpTarget } from "./warpTo";

export interface WarpToState {
  warping: boolean;
  /** When the warp will stop (UT), while warping. */
  target?: number;
  /** Why the last warp ended. */
  ended?: string;
}

const KEYS = [K.ut, K.warpIndex, K.nodes, K.dvStages];

/**
 * Warps to the next maneuver node from this browser, with Telemachus's warp rates alone. It acts on each telemetry
 * update (timers slow down in a background tab; the link's messages don't), and asks for a new rate only when the one
 * it wants changes. It gives up when anyone else changes the warp: WARP STOP, the dial, the keyboard or the game.
 */
export class WarpToNode {
  readonly store = createStore<WarpToState>(() => ({ warping: false }));
  private off: (() => void)[] = [];
  /** The rate last asked for, and whether the game has reached it since. */
  private asked = -1;
  private reached = false;
  /** Sending a command of our own (so the log doesn't take it for someone else's). */
  private own = false;

  constructor(
    private readonly telemetry: TelemetryCache,
    private readonly session: Pick<GameSession, "subscribe">,
    private readonly commands: Pick<CommandService, "send">,
    private readonly log: CommandLog,
  ) {}

  start(): void {
    this.stop();
    this.asked = -1;
    this.reached = false;
    this.store.setState({ warping: true, target: undefined, ended: undefined });
    let seen = this.log.store.getState().entries.at(-1)?.id ?? 0;
    this.off = [
      this.session.subscribe(KEYS),
      this.telemetry.store.subscribe(() => this.step()),
      this.log.store.subscribe((s) => {
        const fresh = s.entries.filter((e) => e.id > seen);
        seen = s.entries.at(-1)?.id ?? seen;
        if (!this.own && fresh.some((e) => e.dir === "up" && e.text.startsWith(CMD.timeWarp))) this.finish("WARP CHANGED");
      }),
    ];
    this.step();
  }

  /** Stop warping now. */
  cancel(): void {
    if (!this.store.getState().warping) return;
    this.ask(0);
    this.finish("CANCELLED");
  }

  private step(): void {
    if (!this.store.getState().warping) return;
    const v = this.telemetry.store.getState().values;
    const ut = asNumber(v[K.ut]), index = asNumber(v[K.warpIndex]);
    if (ut === undefined || index === undefined) return;
    if (!nodesOf(v[K.nodes]).some((n) => n.ut > ut)) {
      if (v[K.nodes] === undefined) return; // not heard yet
      this.ask(0);
      return this.finish("NO NODE AHEAD");
    }
    const t = warpTarget(v[K.nodes], v[K.dvStages], ut);
    if (!t) {
      this.ask(0);
      return this.finish("ARRIVED");
    }
    if (this.store.getState().target !== t.ut) this.store.setState({ target: t.ut });
    const want = warpIndexFor(t.ut - ut);
    if (want === 0) {
      // too close for any warp: the rest goes at 1×
      this.ask(0);
      return this.finish("ARRIVED");
    }
    if (want !== this.asked) return this.ask(want);
    if (index === this.asked) this.reached = true;
    else if (this.reached) this.finish("WARP CHANGED"); // someone changed it in the game
  }

  private ask(index: number): void {
    if (index === this.asked) return;
    this.asked = index;
    this.reached = false;
    this.own = true;
    const sent = this.commands.send(action(CMD.timeWarp, index));
    this.own = false;
    void sent.then((ok) => {
      if (!ok && this.store.getState().warping) this.finish("REFUSED");
    });
  }

  private finish(why: string): void {
    this.stop();
    this.store.setState({ warping: false, target: undefined, ended: why });
  }

  private stop(): void {
    for (const off of this.off) off();
    this.off = [];
  }
}

export const warpToNode = defineService((s) => new WarpToNode(s.telemetry, s.session, s.commands, s.log));
