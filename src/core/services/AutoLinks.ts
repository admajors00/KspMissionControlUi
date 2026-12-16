import { type AutoLink, autoEnable } from "../links/autoLinks";

/**
 * Optional links turn themselves on when the game answers on them, until the operator picks in the LINK dialog (see
 * links/autoLinks.ts). Features contribute the links; app/wiring.ts decides when to check.
 */
export class AutoLinks {
  private running: Promise<void> | null = null;

  constructor(private readonly links: () => AutoLink[]) {}

  check(): Promise<void> {
    return (this.running ??= autoEnable(this.links).finally(() => (this.running = null)));
  }
}
