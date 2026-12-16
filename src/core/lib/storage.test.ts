import { describe, expect, it } from "vitest";
import { memoryStorage, readJson, savedSettings } from "./storage";

const sanitize = (raw: unknown) => ({ n: Number((raw as { n?: number } | undefined)?.n) || 1 });

describe("storage", () => {
  it("falls back when nothing, or nothing readable, is saved", () => {
    expect(readJson(memoryStorage(), "k", sanitize)).toEqual({ n: 1 });
    expect(readJson(memoryStorage({ k: "{oops" }), "k", sanitize)).toEqual({ n: 1 });
  });
  it("saves settings and reads them back", () => {
    const s = memoryStorage();
    savedSettings(s, "k", sanitize).set({ n: 7 });
    expect(savedSettings(s, "k", sanitize).get()).toEqual({ n: 7 });
  });
});
