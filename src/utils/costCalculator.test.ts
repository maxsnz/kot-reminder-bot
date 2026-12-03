import { calculateCost } from "./costCalculator";

const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000, totalTokens: 2_000_000 };

describe("calculateCost", () => {
  it("prices gpt-6-luna", () => {
    expect(calculateCost("gpt-6-luna", usage)).toBe(0.6);
  });

  it("prices a dated snapshot as its base model", () => {
    expect(calculateCost("gpt-5-nano-2025-08-07", usage)).toBe(0.45);
  });

  it("returns null for an unknown model", () => {
    expect(calculateCost("unknown-model", usage)).toBeNull();
  });
});
