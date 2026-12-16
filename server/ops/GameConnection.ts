import type { EngineStatus } from "../../shared/ops/protocol";
import type { GameActions } from "../fault/types";

export type OpenGame = GameActions & { closed?: Promise<Error>; close?: () => Promise<void> };
/** Opens a connection to the game at an address (KrpcGame.connect; a fake in tests). */
export type ConnectGame = (address: string, port: number) => Promise<OpenGame>;

/** The fault engine's own link to the game: connects when SimSup asks, reports its status, and lists the craft. */
export class GameConnection {
  /** Null while not connected. */
  game: OpenGame | null = null;
  craft: { id: string; name: string }[] = [];

  constructor(
    private readonly open: ConnectGame,
    private readonly onStatus: (s: EngineStatus) => void,
    private readonly onCraft: () => void,
  ) {}

  async connect(address: string, port: number): Promise<void> {
    const at = `${address}:${port}`;
    await this.game?.close?.().catch(() => {});
    this.game = null;
    this.onStatus({ state: "connecting", address: at });
    try {
      const g = await this.open(address, port);
      this.game = g;
      this.onStatus({ state: "ready", address: at });
      void g.closed?.then((e) => {
        if (this.game !== g) return;
        this.game = null;
        this.onStatus({ state: "error", address: at, message: `kRPC connection lost: ${e.message}` });
      });
      await this.refreshCraft();
    } catch (e) {
      this.onStatus({ state: "error", address: at, message: (e as Error).message });
    }
  }

  async refreshCraft(): Promise<void> {
    if (!this.game) return;
    try {
      const list = await this.game.craftList();
      if (JSON.stringify(list) === JSON.stringify(this.craft)) return;
      this.craft = list;
      this.onCraft();
    } catch {
      /* connection trouble shows up through `closed` */
    }
  }

  close(): void {
    void this.game?.close?.();
  }
}
