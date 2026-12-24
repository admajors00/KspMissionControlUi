/**
 * The console layout as data: tabs, each a list of items on a 12-column grid. An item is a panel (a registered
 * panel type plus its settings), an empty spacer, or a group holding more items on its own 12-column grid.
 * Pure functions only (unit tested); the store in src/core/layout/LayoutStore.ts applies them and keeps undo history.
 */

export * from "./items";
export * from "./edits";
export * from "./sanitize";
