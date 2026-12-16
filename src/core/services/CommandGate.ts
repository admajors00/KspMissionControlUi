import { createStore } from "zustand/vanilla";

/** Whether this browser's mission role may command the craft. True with no ops hub or no role (solo play). */
export class CommandGate {
  readonly store = createStore<{ command: boolean; role: string | null }>(() => ({ command: true, role: null }));

  set(role: string | null, command: boolean) {
    this.store.setState({ role, command });
  }
  mayCommand(): boolean {
    return this.store.getState().command;
  }
  /** Why a command is refused, or null when it may go. */
  refusal(): string | null {
    const { command, role } = this.store.getState();
    return command ? null : `ROLE ${role ?? ""} MAY NOT COMMAND`.replace("  ", " ");
  }
}
