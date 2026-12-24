import { type StoreApi, createStore } from "zustand/vanilla";
import { isTypingTarget } from "../lib/dom";
import type { CommandGate } from "./CommandGate";
import type { CommandLog } from "./CommandLog";

const TICK_MS = 100;

export interface HeldKeys {
  /** Held keys of the scheme, lower case, in the order pressed. */
  held: readonly string[];
  /** Caps Lock: fine / gentle control. */
  fine: boolean;
}

/**
 * What the armed keyboard does: flying, driving... One scheme owns the keyboard at a time, so W/S never means both
 * "pitch" and "wheel throttle". A new one is a class implementing this, listed in its feature's `controlSchemes`.
 */
export interface ControlScheme {
  readonly id: string;
  readonly keys: ReadonlySet<string>;
  /** Log line when armed. */
  readonly armedText: string;
  /** Why it can't run now ("NEEDS KRPC"), or undefined when it can. Checked when arming. */
  unavailable?(): string | undefined;
  /** The scheme's own state, so the status bar can follow `status`. */
  readonly store: Pick<StoreApi<unknown>, "getState" | "getInitialState" | "subscribe">;
  /** Extra text for the status bar while armed, e.g. "FBW". */
  status(): string;
  /** A key went down (not a repeat). Return true for a one-shot key that isn't to count as held. */
  keyDown?(key: string): boolean;
  keyUp?(key: string): void;
  /** Ten times a second while armed. */
  tick(keys: HeldKeys): Promise<void>;
  /** Let go of everything: keys released, other scheme picked, disarmed. */
  release(): Promise<void>;
  /** The window lost focus, so key releases won't be seen. Held keys are dropped for you. */
  blur?(): void;
  /** The page is closing: neutral inputs, without waiting for answers. */
  unload(): void;
}

export interface KeyboardState extends HeldKeys {
  armed: boolean;
  /** Id of the scheme that is, or would be, armed. */
  scheme: string;
}

/** What KeyboardControl needs of `window`. */
type KeyTarget = Pick<Window, "addEventListener" | "removeEventListener">;

/** Flying and driving from the keyboard: arming, key capture and the 10 Hz loop, shared by every control scheme. */
export class KeyboardControl {
  readonly store = createStore<KeyboardState>(() => ({ armed: false, scheme: "", held: [], fine: false }));
  private readonly schemes = new Map<string, ControlScheme>();

  constructor(
    private readonly gate: CommandGate,
    private readonly log: CommandLog,
  ) {}

  /** Add a scheme; the first one is the default. */
  register(scheme: ControlScheme) {
    this.schemes.set(scheme.id, scheme);
    if (!this.store.getState().scheme) this.store.setState({ scheme: scheme.id });
  }
  scheme(id: string): ControlScheme | undefined {
    return this.schemes.get(id);
  }
  current(): ControlScheme | undefined {
    return this.schemes.get(this.store.getState().scheme);
  }

  /** Arm the keyboard with a scheme (default: the last one used). */
  arm(id = this.store.getState().scheme) {
    const next = this.schemes.get(id);
    if (!next) return;
    if (!this.gate.mayCommand()) {
      this.log.add("sys", "KEYBOARD CONTROL REFUSED: THIS ROLE MAY NOT COMMAND");
      return;
    }
    const why = next.unavailable?.();
    if (why) {
      this.log.add("sys", `KEYBOARD CONTROL REFUSED: ${why}`);
      return;
    }
    const { armed, scheme } = this.store.getState();
    if (armed && scheme === id) return;
    if (armed) void this.current()?.release();
    this.store.setState({ armed: true, scheme: id, held: [] });
    if (!armed) this.log.add("sys", next.armedText);
  }
  disarm() {
    if (!this.store.getState().armed) return;
    this.store.setState({ armed: false, held: [] });
    this.log.add("sys", "KEYBOARD CONTROL SAFED");
    void this.current()?.release();
  }

  /**
   * Capture the keys anywhere on the page (except while typing in a field or with Ctrl/Alt/Meta held) and run the
   * loop. Attached while armed. Returns the function that lets go.
   */
  attach(target: KeyTarget): () => void {
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || isTypingTarget(e.target)) return;
      if (e.key === "Escape") return this.disarm();
      const scheme = this.current();
      const k = e.key.toLowerCase();
      if (!scheme?.keys.has(k)) return;
      e.preventDefault();
      if (e.repeat) return;
      if (scheme.keyDown?.(k)) return;
      const { held } = this.store.getState();
      this.setHeld(held.includes(k) ? held : [...held, k], e.getModifierState?.("CapsLock") ?? false);
    };
    const up = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      this.current()?.keyUp?.(k);
      const { held, fine } = this.store.getState();
      this.setHeld(held.includes(k) ? held.filter((x) => x !== k) : held, e.getModifierState?.("CapsLock") ?? fine);
    };
    // A key released while the window is in the background never sends keyup: drop everything on blur.
    const blur = () => {
      this.store.setState({ held: [] });
      this.current()?.blur?.();
    };
    const unload = () => this.current()?.unload();
    target.addEventListener("keydown", down);
    target.addEventListener("keyup", up);
    target.addEventListener("blur", blur);
    target.addEventListener("beforeunload", unload);
    const timer = setInterval(() => void this.tick(), TICK_MS);
    return () => {
      clearInterval(timer);
      target.removeEventListener("keydown", down);
      target.removeEventListener("keyup", up);
      target.removeEventListener("blur", blur);
      target.removeEventListener("beforeunload", unload);
      this.store.setState({ held: [] });
      void this.current()?.release();
    };
  }

  async tick() {
    const { armed, held, fine } = this.store.getState();
    if (armed) await this.current()?.tick({ held, fine });
  }

  private setHeld(held: readonly string[], fine: boolean) {
    const s = this.store.getState();
    if (held !== s.held || fine !== s.fine) this.store.setState({ held, fine });
  }
}
