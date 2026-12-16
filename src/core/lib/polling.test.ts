import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PolledTask } from "./polling";

describe("PolledTask", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("polls once for all watchers and stops with the last one", async () => {
    let runs = 0;
    const p = new PolledTask(async () => void runs++, 1000);
    const a = p.watch();
    const b = p.watch();
    expect(runs).toBe(1); // the second watcher joins the running call
    await vi.advanceTimersByTimeAsync(2000);
    expect(runs).toBe(3);
    a();
    a(); // releasing twice counts once
    await vi.advanceTimersByTimeAsync(1000);
    expect(runs).toBe(4);
    b();
    await vi.advanceTimersByTimeAsync(5000);
    expect(runs).toBe(4);
  });
});
