import { describe, it, expect } from "vitest";
import { modelLabel, toModelOptions } from "./model-label";

describe("model labels", () => {
  it("shows price and context window when they are known", () => {
    expect(
      modelLabel({ id: "m", pricing: { promptPerM: 0.14, completionPerM: 2.5 }, contextLength: 1_048_576 }),
    ).toBe("m — $0.140/$2.50 per 1M · 1M ctx");
    expect(modelLabel({ id: "free", pricing: { promptPerM: 0, completionPerM: 0 }, contextLength: 128_000 })).toBe(
      "free — $0/$0 per 1M · 128k ctx",
    );
    expect(modelLabel({ id: "plain" })).toBe("plain");
  });

  it("keeps the id as the option value", () => {
    expect(toModelOptions([{ id: "plain" }, { id: "m", contextLength: 8000 }])).toEqual([
      "plain",
      { value: "m", label: "m — 8k ctx" },
    ]);
    expect(toModelOptions(undefined)).toEqual([]);
  });
});
