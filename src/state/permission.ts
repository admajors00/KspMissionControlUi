import { create } from "zustand";

/**
 * Whether this browser's mission role may command the craft. Kept by state/ops from the role table; true with no
 * ops hub or no role (solo play). Lives apart from the ops store so the link store can read it without a cycle.
 */
export const useRoleGate = create<{ command: boolean; role: string | null }>(() => ({ command: true, role: null }));

export const roleMayCommand = () => useRoleGate.getState().command;
